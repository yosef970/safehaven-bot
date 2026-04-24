// ====================================================
// 🍌 Safe Haven Bot - بوت كامل للسيرفر
// ====================================================
// المطور: Claude AI
// الميزات: AI + مودريشن + رتب + ويلكم + لوغز + جيفاوي
// ====================================================

const { Client, GatewayIntentBits, Partials, EmbedBuilder,
  PermissionsBitField, ActionRowBuilder, ButtonBuilder,
  ButtonStyle, ChannelType, AuditLogEvent, Collection } = require('discord.js');

const { GoogleGenerativeAI } = require('@google/generative-ai');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.DirectMessages,
  ],
  partials: [Partials.Channel, Partials.Message, Partials.GuildMember]
});

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const geminiModel = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });

// ====================================================
// ⚙️ الإعدادات - غيّرها حسب سيرفرك
// ====================================================
const CONFIG = {
  PREFIX: '!',
  LOG_CHANNEL: 'logs',
  WELCOME_CHANNEL: 'welcome',
  RULES_CHANNEL: 'rules',
  GENERAL_CHANNEL: 'general',
  STAFF_CHANNEL: 'staff-chat',

  // الرتب بالترتيب من الأعلى للأدنى
  ROLES: {
    OWNER:     { name: 'Owner',     color: 0xFFD700, hoist: true },
    ADMIN:     { name: 'Admin',     color: 0xFF4444, hoist: true },
    MODERATOR: { name: 'Moderator', color: 0xFF8C00, hoist: true },
    HELPER:    { name: 'Helper',    color: 0xFFD700, hoist: true },
    ACTIVE:    { name: 'Active',    color: 0x00FF7F, hoist: true },
    MEMBER:    { name: 'Member',    color: 0xFF69B4, hoist: true },
    NEW:       { name: 'New',       color: 0xC0C0C0, hoist: false },
    MUTED:     { name: 'Muted',     color: 0x808080, hoist: false },
  },

  // عدد الرسائل للترقية أوتوماتيك
  LEVEL_THRESHOLDS: {
    ACTIVE: 100,
    MEMBER: 10,
  },

  // إعدادات الـ AI
  AI_SYSTEM: `أنت مساعد ذكي اسمك "Safe Haven Bot" لسيرفر ديسكورد اسمه "Safe Haven | آمن".
السيرفر مجتمع عربي للدعم النفسي والترفيه.
مهامك: إدارة السيرفر، مساعدة الأعضاء، الإجابة على الأسئلة.
تتحدث بالعربي والإنجليزي. أسلوبك ودود وإيجابي.
إذا طُلب منك أمر إداري، اشرح ماذا سيحدث بدون تنفيذه فعلياً (التنفيذ يتم بكود منفصل).
اجعل ردودك قصيرة وواضحة.`,
};

// ====================================================
// 💾 قاعدة بيانات بسيطة في الذاكرة
// ====================================================
const db = {
  messages: new Map(), // userId -> count
  warns: new Map(),    // userId -> [{reason, date, by}]
  giveaways: new Map(),// messageId -> giveaway data
  aiChats: new Map(),  // userId -> conversation history
};

// ====================================================
// 🛠️ دوال مساعدة
// ====================================================

// إيجاد أو إنشاء رتبة
async function getOrCreateRole(guild, roleKey) {
  const roleConfig = CONFIG.ROLES[roleKey];
  let role = guild.roles.cache.find(r => r.name === roleConfig.name);
  if (!role) {
    role = await guild.roles.create({
      name: roleConfig.name,
      color: roleConfig.color,
      hoist: roleConfig.hoist,
      mentionable: true,
    });
  }
  return role;
}

// إيجاد قناة بالاسم
function findChannel(guild, name) {
  return guild.channels.cache.find(
    c => c.name === name && c.type === ChannelType.GuildText
  );
}

// إرسال لوغ
async function sendLog(guild, embed) {
  const logChannel = findChannel(guild, CONFIG.LOG_CHANNEL);
  if (logChannel) await logChannel.send({ embeds: [embed] }).catch(() => {});
}

// إنشاء embed منسق
function makeEmbed(title, description, color = 0x5865F2) {
  return new EmbedBuilder()
    .setTitle(title)
    .setDescription(description)
    .setColor(color)
    .setTimestamp()
    .setFooter({ text: '🍌 Safe Haven Bot' });
}

// ====================================================
// 🎨 إعداد السيرفر الكامل (أمر !setup)
// ====================================================
async function setupServer(guild, channel) {
  await channel.send('⏳ جاري إعداد السيرفر... هذا يأخذ بضع ثوان.');

  try {
    // 1. إنشاء الرتب
    await channel.send('🎭 إنشاء الرتب...');
    for (const key of Object.keys(CONFIG.ROLES)) {
      await getOrCreateRole(guild, key);
      await new Promise(r => setTimeout(r, 500)); // تأخير لتجنب Rate Limit
    }

    // 2. إعداد رتبة Muted
    const mutedRole = await getOrCreateRole(guild, 'MUTED');
    for (const ch of guild.channels.cache.values()) {
      if (ch.type === ChannelType.GuildText) {
        await ch.permissionOverwrites.edit(mutedRole, {
          SendMessages: false,
          AddReactions: false,
        }).catch(() => {});
      }
    }

    // 3. ألوان وترتيب الرتب
    await channel.send('🎨 تعديل ألوان الرتب...');
    const roleOrder = ['MUTED', 'NEW', 'MEMBER', 'ACTIVE', 'HELPER', 'MODERATOR', 'ADMIN'];
    for (let i = 0; i < roleOrder.length; i++) {
      const role = guild.roles.cache.find(r => r.name === CONFIG.ROLES[roleOrder[i]].name);
      if (role) {
        await role.setColor(CONFIG.ROLES[roleOrder[i]].color);
        await new Promise(r => setTimeout(r, 300));
      }
    }

    // 4. إرسال رسالة الويلكم
    await channel.send('👋 إعداد رسالة الويلكم...');
    const welcomeChannel = findChannel(guild, CONFIG.WELCOME_CHANNEL);
    if (welcomeChannel) {
      const welcomeEmbed = makeEmbed(
        '🍌 مرحباً بك في Safe Haven | آمن',
        `> **مرحباً بك في مجتمعنا الآمن!** 💛\n\n` +
        `📋 اقرأ القوانين في <#${findChannel(guild, CONFIG.RULES_CHANNEL)?.id || 'rules'}>\n` +
        `💬 تفاعل في <#${findChannel(guild, CONFIG.GENERAL_CHANNEL)?.id || 'general'}>\n` +
        `🆘 إذا احتجت دعم تفضل في قنوات Mental Support\n\n` +
        `*نحن سعداء بوجودك معنا* 🌟`,
        0xFFD700
      ).setImage('https://i.imgur.com/safe-haven-banner.png');

      await welcomeChannel.send({ embeds: [welcomeEmbed] });
    }

    // 5. إرسال القوانين
    await channel.send('📜 إرسال القوانين...');
    const rulesChannel = findChannel(guild, CONFIG.RULES_CHANNEL);
    if (rulesChannel) {
      const rulesEmbed = makeEmbed(
        '📜 قوانين السيرفر | Server Rules',
        `**يجب الالتزام بهذه القوانين:**\n\n` +
        `**1️⃣ الاحترام المتبادل**\n> احترم جميع الأعضاء بغض النظر عن آرائهم\n\n` +
        `**2️⃣ لا للتحرش**\n> أي شكل من أشكال التحرش يؤدي للباند الفوري\n\n` +
        `**3️⃣ لا للسبام**\n> لا ترسل رسائل متكررة أو إعلانات بدون إذن\n\n` +
        `**4️⃣ المحتوى المناسب**\n> لا صور أو فيديوهات غير لائقة\n\n` +
        `**5️⃣ الخصوصية**\n> لا تشارك معلومات الآخرين بدون إذنهم\n\n` +
        `**6️⃣ اتبع تعليمات الستاف**\n> قرارات الإدارة نهائية\n\n` +
        `*مخالفة القوانين = تحذير ثم ميوت ثم باند* ⚠️`,
        0xFF4444
      );
      await rulesChannel.send({ embeds: [rulesEmbed] });
    }

    await channel.send({
      embeds: [makeEmbed(
        '✅ تم إعداد السيرفر بنجاح!',
        `**تم إنجاز:**\n✅ إنشاء ${Object.keys(CONFIG.ROLES).length} رتب\n✅ تعديل الألوان\n✅ إعداد صلاحيات Muted\n✅ إرسال الويلكم والقوانين\n\n*السيرفر جاهز للاستخدام!* 🎉`,
        0x00FF7F
      )]
    });

  } catch (err) {
    console.error('Setup error:', err);
    await channel.send(`❌ خطأ أثناء الإعداد: ${err.message}`);
  }
}

// ====================================================
// 🤖 نظام AI
// ====================================================
async function askAI(userId, userMessage) {
  if (!db.aiChats.has(userId)) db.aiChats.set(userId, []);
  const history = db.aiChats.get(userId);

  try {
    const chat = geminiModel.startChat({
      history: history,
      generationConfig: { maxOutputTokens: 500 },
      systemInstruction: CONFIG.AI_SYSTEM,
    });

    const result = await chat.sendMessage(userMessage);
    const reply = result.response.text();

    history.push({ role: 'user', parts: [{ text: userMessage }] });
    history.push({ role: 'model', parts: [{ text: reply }] });
    if (history.length > 20) history.splice(0, 2);

    return reply;
  } catch (err) {
    console.error('Gemini error:', err);
    return '❌ عذراً، حدث خطأ مع الـ AI. حاول مجدداً لاحقاً.';
  }
}

// ====================================================
// 🎉 نظام الـ Giveaway
// ====================================================
async function startGiveaway(channel, duration, winners, prize, host) {
  const endTime = Date.now() + duration;

  const embed = makeEmbed(
    `🎉 GIVEAWAY | مسابقة`,
    `**الجائزة:** ${prize}\n\n` +
    `👑 **المنظم:** ${host}\n` +
    `🏆 **عدد الفائزين:** ${winners}\n` +
    `⏰ **ينتهي:** <t:${Math.floor(endTime / 1000)}:R>\n\n` +
    `*اضغط 🎉 للمشاركة!*`,
    0xFFD700
  );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('giveaway_join').setLabel('🎉 شارك').setStyle(ButtonStyle.Primary)
  );

  const msg = await channel.send({ embeds: [embed], components: [row] });

  db.giveaways.set(msg.id, {
    prize, winners, endTime,
    hostId: host.id,
    channelId: channel.id,
    participants: new Set(),
    ended: false,
  });

  // Timer لإنهاء الـ Giveaway
  setTimeout(() => endGiveaway(msg.id, channel.guild), duration);
  return msg;
}

async function endGiveaway(messageId, guild) {
  const giveaway = db.giveaways.get(messageId);
  if (!giveaway || giveaway.ended) return;
  giveaway.ended = true;

  const channel = guild.channels.cache.get(giveaway.channelId);
  if (!channel) return;

  const participants = [...giveaway.participants];
  if (participants.length === 0) {
    return channel.send({ embeds: [makeEmbed('🎉 انتهت المسابقة', '❌ لا يوجد مشاركين!', 0xFF4444)] });
  }

  const winnerCount = Math.min(giveaway.winners, participants.length);
  const winners = [];
  const pool = [...participants];
  for (let i = 0; i < winnerCount; i++) {
    const idx = Math.floor(Math.random() * pool.length);
    winners.push(pool.splice(idx, 1)[0]);
  }

  const winnerMentions = winners.map(id => `<@${id}>`).join(', ');
  await channel.send({
    embeds: [makeEmbed(
      '🎉 انتهت المسابقة!',
      `**الجائزة:** ${giveaway.prize}\n\n🏆 **الفائزون:** ${winnerMentions}\n\nمبروك! 🎊`,
      0x00FF7F
    )]
  });
}

// ====================================================
// 📊 نظام الترقية التلقائية
// ====================================================
async function checkLevelUp(member, msgCount) {
  if (msgCount === CONFIG.LEVEL_THRESHOLDS.MEMBER) {
    const role = await getOrCreateRole(member.guild, 'MEMBER');
    const newRole = member.guild.roles.cache.find(r => r.name === CONFIG.ROLES.NEW.name);
    if (newRole) await member.roles.remove(newRole).catch(() => {});
    await member.roles.add(role).catch(() => {});
    const gen = findChannel(member.guild, CONFIG.GENERAL_CHANNEL);
    if (gen) gen.send({ embeds: [makeEmbed('⬆️ ترقية!', `مبروك ${member} حصلت على رتبة **Member** 🩷`, 0xFF69B4)] });
  }

  if (msgCount === CONFIG.LEVEL_THRESHOLDS.ACTIVE) {
    const role = await getOrCreateRole(member.guild, 'ACTIVE');
    await member.roles.add(role).catch(() => {});
    const gen = findChannel(member.guild, CONFIG.GENERAL_CHANNEL);
    if (gen) gen.send({ embeds: [makeEmbed('⬆️ ترقية!', `مبروك ${member} حصلت على رتبة **Active** ✨`, 0x00FF7F)] });
  }
}

// ====================================================
// 📨 الأوامر
// ====================================================
const commands = {
  // ===== أوامر الإعداد =====
  async setup(message) {
    if (!message.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return message.reply('❌ هذا الأمر للأدمن فقط!');
    }
    await setupServer(message.guild, message.channel);
  },

  // ===== مودريشن =====
  async ban(message, args) {
    if (!message.member.permissions.has(PermissionsBitField.Flags.BanMembers))
      return message.reply('❌ ما عندك صلاحية!');
    const target = message.mentions.members.first();
    if (!target) return message.reply('❌ حدد عضو! مثال: `!ban @عضو السبب`');
    const reason = args.slice(1).join(' ') || 'لا يوجد سبب';
    await target.ban({ reason, deleteMessageSeconds: 86400 });
    message.reply({ embeds: [makeEmbed('🔨 باند', `تم باند **${target.user.tag}**\nالسبب: ${reason}`, 0xFF4444)] });
    sendLog(message.guild, makeEmbed('🔨 باند', `**العضو:** ${target.user.tag}\n**السبب:** ${reason}\n**الستاف:** ${message.author.tag}`, 0xFF4444));
  },

  async kick(message, args) {
    if (!message.member.permissions.has(PermissionsBitField.Flags.KickMembers))
      return message.reply('❌ ما عندك صلاحية!');
    const target = message.mentions.members.first();
    if (!target) return message.reply('❌ حدد عضو!');
    const reason = args.slice(1).join(' ') || 'لا يوجد سبب';
    await target.kick(reason);
    message.reply({ embeds: [makeEmbed('👢 كيك', `تم كيك **${target.user.tag}**\nالسبب: ${reason}`, 0xFF8C00)] });
    sendLog(message.guild, makeEmbed('👢 كيك', `**العضو:** ${target.user.tag}\n**السبب:** ${reason}\n**الستاف:** ${message.author.tag}`, 0xFF8C00));
  },

  async mute(message, args) {
    if (!message.member.permissions.has(PermissionsBitField.Flags.ModerateMembers))
      return message.reply('❌ ما عندك صلاحية!');
    const target = message.mentions.members.first();
    if (!target) return message.reply('❌ حدد عضو!');
    const mutedRole = await getOrCreateRole(message.guild, 'MUTED');
    await target.roles.add(mutedRole);
    const reason = args.slice(1).join(' ') || 'لا يوجد سبب';
    message.reply({ embeds: [makeEmbed('🔇 ميوت', `تم ميوت **${target.user.tag}**\nالسبب: ${reason}`, 0x808080)] });
    sendLog(message.guild, makeEmbed('🔇 ميوت', `**العضو:** ${target.user.tag}\n**السبب:** ${reason}\n**الستاف:** ${message.author.tag}`, 0x808080));
  },

  async unmute(message) {
    if (!message.member.permissions.has(PermissionsBitField.Flags.ModerateMembers))
      return message.reply('❌ ما عندك صلاحية!');
    const target = message.mentions.members.first();
    if (!target) return message.reply('❌ حدد عضو!');
    const mutedRole = message.guild.roles.cache.find(r => r.name === CONFIG.ROLES.MUTED.name);
    if (mutedRole) await target.roles.remove(mutedRole);
    message.reply({ embeds: [makeEmbed('🔊 أنميوت', `تم رفع الميوت عن **${target.user.tag}**`, 0x00FF7F)] });
  },

  async warn(message, args) {
    if (!message.member.permissions.has(PermissionsBitField.Flags.ModerateMembers))
      return message.reply('❌ ما عندك صلاحية!');
    const target = message.mentions.members.first();
    if (!target) return message.reply('❌ حدد عضو!');
    const reason = args.slice(1).join(' ') || 'لا يوجد سبب';
    if (!db.warns.has(target.id)) db.warns.set(target.id, []);
    const warns = db.warns.get(target.id);
    warns.push({ reason, date: new Date().toLocaleDateString('ar'), by: message.author.tag });

    message.reply({ embeds: [makeEmbed('⚠️ تحذير', `تم تحذير **${target.user.tag}**\nالسبب: ${reason}\nإجمالي التحذيرات: **${warns.length}**`, 0xFFD700)] });
    sendLog(message.guild, makeEmbed('⚠️ تحذير', `**العضو:** ${target.user.tag}\n**السبب:** ${reason}\n**الستاف:** ${message.author.tag}\n**المجموع:** ${warns.length}`, 0xFFD700));

    // أوتوماتيك بعد 3 تحذيرات
    if (warns.length >= 3) {
      const mutedRole = await getOrCreateRole(message.guild, 'MUTED');
      await target.roles.add(mutedRole);
      message.channel.send({ embeds: [makeEmbed('🔇 ميوت أوتوماتيك', `${target} وصل لـ 3 تحذيرات - تم الميوت أوتوماتيكياً`, 0xFF4444)] });
    }
  },

  async warns(message) {
    const target = message.mentions.members.first() || message.member;
    const warns = db.warns.get(target.id) || [];
    const list = warns.length ? warns.map((w, i) => `**${i + 1}.** ${w.reason} - ${w.date}`).join('\n') : 'لا يوجد تحذيرات';
    message.reply({ embeds: [makeEmbed(`⚠️ تحذيرات ${target.user.username}`, list, 0xFFD700)] });
  },

  async clearwarn(message) {
    if (!message.member.permissions.has(PermissionsBitField.Flags.Administrator))
      return message.reply('❌ للأدمن فقط!');
    const target = message.mentions.members.first();
    if (!target) return message.reply('❌ حدد عضو!');
    db.warns.delete(target.id);
    message.reply({ embeds: [makeEmbed('✅ مسح التحذيرات', `تم مسح تحذيرات **${target.user.tag}**`, 0x00FF7F)] });
  },

  async purge(message, args) {
    if (!message.member.permissions.has(PermissionsBitField.Flags.ManageMessages))
      return message.reply('❌ ما عندك صلاحية!');
    const amount = parseInt(args[0]);
    if (!amount || amount < 1 || amount > 100) return message.reply('❌ حدد رقم من 1 إلى 100');
    await message.channel.bulkDelete(amount + 1, true);
    const m = await message.channel.send({ embeds: [makeEmbed('🗑️ حذف', `تم حذف **${amount}** رسالة`, 0xFF8C00)] });
    setTimeout(() => m.delete().catch(() => {}), 3000);
  },

  // ===== أوامر الرتب =====
  async addrole(message, args) {
    if (!message.member.permissions.has(PermissionsBitField.Flags.ManageRoles))
      return message.reply('❌ ما عندك صلاحية!');
    const target = message.mentions.members.first();
    const roleName = args.slice(1).join(' ');
    if (!target || !roleName) return message.reply('❌ الاستخدام: `!addrole @عضو اسم الرتبة`');
    const role = message.guild.roles.cache.find(r => r.name.toLowerCase() === roleName.toLowerCase());
    if (!role) return message.reply(`❌ الرتبة "${roleName}" غير موجودة`);
    await target.roles.add(role);
    message.reply({ embeds: [makeEmbed('✅ إضافة رتبة', `تم إعطاء ${target} رتبة **${role.name}**`, 0x00FF7F)] });
  },

  async removerole(message, args) {
    if (!message.member.permissions.has(PermissionsBitField.Flags.ManageRoles))
      return message.reply('❌ ما عندك صلاحية!');
    const target = message.mentions.members.first();
    const roleName = args.slice(1).join(' ');
    if (!target || !roleName) return message.reply('❌ الاستخدام: `!removerole @عضو اسم الرتبة`');
    const role = message.guild.roles.cache.find(r => r.name.toLowerCase() === roleName.toLowerCase());
    if (!role) return message.reply(`❌ الرتبة "${roleName}" غير موجودة`);
    await target.roles.remove(role);
    message.reply({ embeds: [makeEmbed('✅ إزالة رتبة', `تم إزالة رتبة **${role.name}** من ${target}`, 0xFF8C00)] });
  },

  async roles(message) {
    const roles = message.guild.roles.cache
      .filter(r => r.name !== '@everyone')
      .sort((a, b) => b.position - a.position)
      .map(r => `${r} - ${r.members.size} عضو`)
      .join('\n');
    message.reply({ embeds: [makeEmbed('📋 رتب السيرفر', roles || 'لا يوجد رتب', 0x5865F2)] });
  },

  // ===== Giveaway =====
  async gstart(message, args) {
    if (!message.member.permissions.has(PermissionsBitField.Flags.ManageMessages))
      return message.reply('❌ ما عندك صلاحية!');
    // !gstart 1h 1 iPhone 15
    const timeStr = args[0];
    const winners = parseInt(args[1]) || 1;
    const prize = args.slice(2).join(' ') || 'جائزة مفاجئة';

    let duration = 0;
    if (timeStr?.includes('m')) duration = parseInt(timeStr) * 60 * 1000;
    else if (timeStr?.includes('h')) duration = parseInt(timeStr) * 60 * 60 * 1000;
    else if (timeStr?.includes('d')) duration = parseInt(timeStr) * 24 * 60 * 60 * 1000;
    else return message.reply('❌ الاستخدام: `!gstart 1h 1 اسم الجائزة` (m=دقائق, h=ساعات, d=أيام)');

    await startGiveaway(message.channel, duration, winners, prize, message.author);
  },

  async gend(message, args) {
    if (!message.member.permissions.has(PermissionsBitField.Flags.ManageMessages))
      return message.reply('❌ ما عندك صلاحية!');
    const msgId = args[0];
    if (!msgId) return message.reply('❌ حدد ID الرسالة');
    endGiveaway(msgId, message.guild);
  },

  // ===== معلومات =====
  async userinfo(message) {
    const target = message.mentions.members.first() || message.member;
    const msgCount = db.messages.get(target.id) || 0;
    const warns = (db.warns.get(target.id) || []).length;
    const roles = target.roles.cache.filter(r => r.name !== '@everyone').map(r => r.toString()).join(', ') || 'لا يوجد';

    message.reply({ embeds: [makeEmbed(
      `👤 ${target.user.username}`,
      `**ID:** ${target.id}\n**انضم:** <t:${Math.floor(target.joinedTimestamp / 1000)}:R>\n**الحساب:** <t:${Math.floor(target.user.createdTimestamp / 1000)}:R>\n**الرسائل:** ${msgCount}\n**التحذيرات:** ${warns}\n**الرتب:** ${roles}`,
      target.displayColor || 0x5865F2
    ).setThumbnail(target.user.displayAvatarURL())] });
  },

  async serverinfo(message) {
    const guild = message.guild;
    message.reply({ embeds: [makeEmbed(
      `🏠 ${guild.name}`,
      `**ID:** ${guild.id}\n**الأعضاء:** ${guild.memberCount}\n**القنوات:** ${guild.channels.cache.size}\n**الرتب:** ${guild.roles.cache.size}\n**أنشئ:** <t:${Math.floor(guild.createdTimestamp / 1000)}:R>`,
      0x5865F2
    ).setThumbnail(guild.iconURL())] });
  },

  async stats(message) {
    const msgCount = db.messages.get(message.author.id) || 0;
    const warns = (db.warns.get(message.author.id) || []).length;
    message.reply({ embeds: [makeEmbed(
      `📊 إحصائياتك`,
      `**رسائلك:** ${msgCount}\n**تحذيراتك:** ${warns}\n**رتبتك:** ${message.member.roles.highest.toString()}`,
      0x5865F2
    )] });
  },

  // ===== AI =====
  async ai(message, args) {
    if (!args.length) return message.reply('❌ اكتب سؤالك بعد `!ai`');
    const typing = await message.channel.sendTyping();
    const reply = await askAI(message.author.id, args.join(' '));
    message.reply({ embeds: [makeEmbed('🤖 Safe Haven AI', reply, 0x5865F2)] });
  },

  // ===== مساعدة =====
  async help(message) {
    const embed = makeEmbed(
      '📋 أوامر Safe Haven Bot',
      `**🛡️ مودريشن:**\n` +
      `\`!ban @عضو السبب\` - باند\n\`!kick @عضو السبب\` - كيك\n\`!mute @عضو السبب\` - ميوت\n\`!unmute @عضو\` - رفع ميوت\n\`!warn @عضو السبب\` - تحذير\n\`!warns @عضو\` - عرض التحذيرات\n\`!clearwarn @عضو\` - مسح التحذيرات\n\`!purge رقم\` - حذف رسائل\n\n` +
      `**🎭 رتب:**\n` +
      `\`!addrole @عضو الرتبة\` - إضافة رتبة\n\`!removerole @عضو الرتبة\` - إزالة رتبة\n\`!roles\` - عرض الرتب\n\n` +
      `**🎉 مسابقات:**\n` +
      `\`!gstart 1h 1 الجائزة\` - بدء مسابقة\n\`!gend ID\` - إنهاء مسابقة\n\n` +
      `**📊 معلومات:**\n` +
      `\`!userinfo @عضو\` - معلومات عضو\n\`!serverinfo\` - معلومات السيرفر\n\`!stats\` - إحصائياتك\n\n` +
      `**🤖 AI:**\n` +
      `\`!ai سؤالك\` - اسأل الـ AI\n` +
      `أو **منشن البوت** مباشرة!\n\n` +
      `**⚙️ إعداد:**\n` +
      `\`!setup\` - إعداد السيرفر كامل (أدمن فقط)`,
      0x5865F2
    );
    message.reply({ embeds: [embed] });
  },

  async ping(message) {
    message.reply({ embeds: [makeEmbed('🏓 Pong!', `⚡ Latency: **${client.ws.ping}ms**`, 0x00FF7F)] });
  },
};

// ====================================================
// 📡 Events
// ====================================================

// رسالة الويلكم عند انضمام عضو
client.on('guildMemberAdd', async (member) => {
  const welcomeChannel = findChannel(member.guild, CONFIG.WELCOME_CHANNEL);
  if (welcomeChannel) {
    const embed = makeEmbed(
      `👋 مرحباً ${member.user.username}!`,
      `> أهلاً وسهلاً في **Safe Haven | آمن** 🍌\n\n` +
      `أنت العضو رقم **${member.guild.memberCount}**!\n` +
      `اقرأ القوانين واستمتع بوقتك معنا 💛`,
      0xFFD700
    ).setThumbnail(member.user.displayAvatarURL({ dynamic: true }));

    await welcomeChannel.send({ content: `${member}`, embeds: [embed] });
  }

  // إعطاء رتبة New
  const newRole = await getOrCreateRole(member.guild, 'NEW').catch(() => null);
  if (newRole) await member.roles.add(newRole).catch(() => {});

  // لوغ
  sendLog(member.guild, makeEmbed('✅ عضو جديد', `${member.user.tag} انضم للسيرفر\nID: ${member.id}`, 0x00FF7F));
});

// لوغ مغادرة عضو
client.on('guildMemberRemove', (member) => {
  sendLog(member.guild, makeEmbed('❌ عضو غادر', `${member.user.tag} غادر السيرفر`, 0xFF4444));
});

// معالجة الرسائل
client.on('messageCreate', async (message) => {
  if (message.author.bot || !message.guild) return;

  // عداد الرسائل
  const count = (db.messages.get(message.author.id) || 0) + 1;
  db.messages.set(message.author.id, count);
  await checkLevelUp(message.member, count);

  // منشن البوت = AI
  if (message.mentions.has(client.user)) {
    const text = message.content.replace(`<@${client.user.id}>`, '').trim();
    if (text) {
      await message.channel.sendTyping();
      const reply = await askAI(message.author.id, text);
      return message.reply({ embeds: [makeEmbed('🤖 Safe Haven AI', reply, 0x5865F2)] });
    }
  }

  // معالجة الأوامر
  if (!message.content.startsWith(CONFIG.PREFIX)) return;
  const args = message.content.slice(CONFIG.PREFIX.length).trim().split(/\s+/);
  const cmd = args.shift().toLowerCase();

  if (commands[cmd]) {
    try {
      await commands[cmd](message, args);
    } catch (err) {
      console.error(`Error in command ${cmd}:`, err);
      message.reply(`❌ خطأ: ${err.message}`).catch(() => {});
    }
  }
});

// معالجة أزرار الـ Giveaway
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isButton()) return;

  if (interaction.customId === 'giveaway_join') {
    const giveaway = db.giveaways.get(interaction.message.id);
    if (!giveaway || giveaway.ended) {
      return interaction.reply({ content: '❌ هذه المسابقة انتهت!', ephemeral: true });
    }
    if (giveaway.participants.has(interaction.user.id)) {
      giveaway.participants.delete(interaction.user.id);
      return interaction.reply({ content: '❌ تم إلغاء مشاركتك!', ephemeral: true });
    }
    giveaway.participants.add(interaction.user.id);
    interaction.reply({ content: `✅ تم تسجيلك! المشاركون: **${giveaway.participants.size}**`, ephemeral: true });
  }
});

// لوغ حذف الرسائل
client.on('messageDelete', (message) => {
  if (message.author?.bot) return;
  sendLog(message.guild, makeEmbed(
    '🗑️ رسالة محذوفة',
    `**الكاتب:** ${message.author?.tag || 'مجهول'}\n**القناة:** ${message.channel}\n**المحتوى:** ${message.content?.slice(0, 500) || 'لا يوجد نص'}`,
    0xFF8C00
  ));
});

// ====================================================
// 🚀 تشغيل البوت
// ====================================================
client.once('ready', () => {
  console.log(`✅ البوت شغال: ${client.user.tag}`);
  console.log(`📊 السيرفرات: ${client.guilds.cache.size}`);
  client.user.setActivity('Safe Haven | !help', { type: 3 }); // Watching
});

client.login(process.env.DISCORD_TOKEN);
