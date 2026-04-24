// ====================================================
// 🍌 Safe Haven Bot v2.0 - نسخة كاملة محسّنة
// ====================================================
// ✅ AI كامل بالعربي (Gemini) - محادثة حقيقية
// ✅ صيانة السيرفر بالبروموت (!do)
// ✅ حماية من الرايدات أوتوماتيك
// ✅ مودريشن كامل
// ✅ نظام رتب + ترقية أوتوماتيك
// ✅ ويلكم + لوغز + جيفاوي
// ====================================================

const {
  Client, GatewayIntentBits, Partials, EmbedBuilder,
  PermissionsBitField, ActionRowBuilder, ButtonBuilder,
  ButtonStyle, ChannelType, Collection
} = require('discord.js');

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
    GatewayIntentBits.GuildPresences,
  ],
  partials: [Partials.Channel, Partials.Message, Partials.GuildMember]
});

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// ====================================================
// ⚙️ الإعدادات
// ====================================================
const CONFIG = {
  PREFIX: '!',
  CHANNELS: { LOG: 'logs', WELCOME: 'welcome', RULES: 'rules', GENERAL: 'general', STAFF: 'staff-chat' },
  ROLES: {
    OWNER:     { name: 'Owner',     color: 0xFFD700, hoist: true },
    ADMIN:     { name: 'Admin',     color: 0xFF4444, hoist: true },
    MODERATOR: { name: 'Moderator', color: 0xFF8C00, hoist: true },
    HELPER:    { name: 'Helper',    color: 0xF0C040, hoist: true },
    ACTIVE:    { name: 'Active',    color: 0x00FF7F, hoist: true },
    MEMBER:    { name: 'Member',    color: 0xFF69B4, hoist: true },
    NEW:       { name: 'New',       color: 0xAAAAAA, hoist: false },
    MUTED:     { name: 'Muted',     color: 0x555555, hoist: false },
  },
  LEVELS: { MEMBER: 10, ACTIVE: 100 },
  ANTI_RAID: { enabled: true, threshold: 5, window: 8000, minAge: 7, action: 'kick' },
};

// ====================================================
// 💾 الذاكرة
// ====================================================
const db = {
  messages:    new Map(),
  warns:       new Map(),
  giveaways:   new Map(),
  aiSessions:  new Map(), // userId -> gemini chat object
  recentJoins: [],
  raidMode:    false,
};

// ====================================================
// 🛠️ دوال مساعدة
// ====================================================
const delay = ms => new Promise(r => setTimeout(r, ms));

function findChannel(guild, name) {
  return guild.channels.cache.find(c => c.name === name && c.type === ChannelType.GuildText);
}

function makeEmbed(title, desc, color = 0x5865F2) {
  return new EmbedBuilder()
    .setTitle(title).setDescription(desc)
    .setColor(color).setTimestamp()
    .setFooter({ text: '🍌 Safe Haven Bot v2.0' });
}

async function sendLog(guild, embed) {
  const c = findChannel(guild, CONFIG.CHANNELS.LOG);
  if (c) await c.send({ embeds: [embed] }).catch(() => {});
}

async function getOrMakeRole(guild, key) {
  const cfg = CONFIG.ROLES[key];
  let role = guild.roles.cache.find(r => r.name === cfg.name);
  if (!role) {
    role = await guild.roles.create({ name: cfg.name, color: cfg.color, hoist: cfg.hoist, mentionable: true });
  }
  return role;
}

// ====================================================
// 🤖 نظام AI - محادثة حقيقية مع ذاكرة
// ====================================================
const AI_SYSTEM = `أنت "Safe Haven Bot"، مساعد ذكي لسيرفر ديسكورد اسمه "Safe Haven | آمن".
السيرفر مجتمع عربي للدعم النفسي والترفيه والألعاب.
تتكلم بالعربي بشكل طبيعي وودود. تفهم الإنجليزي وترد بالعربي.
أجوبتك قصيرة وواضحة (2-3 جمل).
إذا تكلم أحد عن حزن أو اكتئاب، كن داعماً ولطيفاً.
لا تقول أنك AI أو نموذج، قل فقط أنت "Safe Haven Bot".`;

async function chatWithAI(userId, userMessage) {
  try {
    if (!db.aiSessions.has(userId)) {
      const model = genAI.getGenerativeModel({
        model: 'gemini-2.0-flash',
        systemInstruction: AI_SYSTEM,
      });
      const session = model.startChat({
        generationConfig: { maxOutputTokens: 400, temperature: 0.85 },
        history: [],
      });
      db.aiSessions.set(userId, session);
    }
    const session = db.aiSessions.get(userId);
    const result = await session.sendMessage(userMessage);
    return result.response.text();
  } catch (err) {
    console.error('AI Error:', err.message);
    db.aiSessions.delete(userId); // إعادة ضبط الجلسة
    return '❌ حدث خطأ مع الـ AI، جرب مجدداً.';
  }
}

// ====================================================
// 🧠 نظام الصيانة بالبروموت - (!do)
// ====================================================
async function runPrompt(guild, prompt, channel) {
  const statusMsg = await channel.send({ embeds: [makeEmbed('🤖 جاري التحليل...', `**طلبك:** ${prompt}`, 0x5865F2)] });

  const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });

  const currentRoles = guild.roles.cache.map(r => `"${r.name}"`).join(', ');
  const currentChannels = guild.channels.cache.filter(c => c.type === ChannelType.GuildText).map(c => `"${c.name}"`).join(', ');

  const parsePrompt = `أنت مساعد إدارة سيرفر ديسكورد.

معلومات السيرفر:
- الاسم: ${guild.name}
- الرتب الموجودة: ${currentRoles}
- القنوات النصية: ${currentChannels}

طلب المدير: "${prompt}"

أجب بـ JSON فقط، لا تضف أي نص خارج الـ JSON:
{
  "summary": "ما ستفعله باختصار",
  "actions": [
    { "type": "color_role", "roleName": "اسم الرتبة الموجودة", "color": "#RRGGBB" },
    { "type": "rename_role", "oldName": "القديم", "newName": "الجديد" },
    { "type": "create_role", "name": "الاسم", "color": "#RRGGBB", "hoist": true },
    { "type": "delete_role", "roleName": "الاسم" },
    { "type": "send_message", "channel": "اسم_القناة", "title": "العنوان", "message": "النص" },
    { "type": "rename_channel", "oldName": "القديم", "newName": "الجديد" },
    { "type": "setup_muted" },
    { "type": "send_rules", "channel": "rules" },
    { "type": "send_welcome", "channel": "welcome" }
  ]
}`;

  let actions = [], summary = 'تنفيذ الطلب';
  try {
    const res = await model.generateContent(parsePrompt);
    let text = res.response.text().trim();
    console.log('AI raw:', text.slice(0, 200));
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('No JSON in response');
    const parsed = JSON.parse(jsonMatch[0]);
    actions = parsed.actions || [];
    summary = parsed.summary || summary;
    console.log('Actions:', actions.length);
  } catch (e) {
    console.error('Parse error:', e.message);
    await statusMsg.edit({ embeds: [makeEmbed('❌ خطأ', `تأكد من GEMINI_API_KEY في Railway\n\nأمثلة:\n\`!do عدل لون رتبة Member لوردي\`\n\`!do انشئ رتبة VIP ذهبية\``, 0xFF4444)] });
    return;
  }

  const planText = actions.map((a, i) => `**${i+1}.** ${describeAction(a)}`).join('\n');
  await statusMsg.edit({ embeds: [makeEmbed('📋 خطة التنفيذ', `**الملخص:** ${summary}\n\n${planText}\n\n*جاري التنفيذ...*`, 0xFFD700)] });
  await delay(1500);

  const results = [];
  for (const action of actions) {
    try {
      const msg = await doAction(guild, action);
      results.push(`✅ ${msg}`);
    } catch (e) {
      results.push(`❌ فشل: ${describeAction(action)} — ${e.message}`);
    }
    await delay(700);
  }

  await channel.send({ embeds: [makeEmbed('✅ تم التنفيذ!', results.join('\n') || 'لا إجراءات', 0x00FF7F)] });
}

function describeAction(a) {
  const map = {
    color_role: () => `تغيير لون "${a.roleName}" إلى ${a.color}`,
    rename_role: () => `تغيير اسم "${a.oldName}" إلى "${a.newName}"`,
    create_role: () => `إنشاء رتبة "${a.name}" (${a.color})`,
    delete_role: () => `حذف رتبة "${a.roleName}"`,
    send_message: () => `إرسال رسالة في #${a.channel}`,
    rename_channel: () => `تغيير قناة "${a.oldName}" إلى "${a.newName}"`,
    setup_muted: () => `إعداد صلاحيات Muted`,
    send_rules: () => `إرسال القوانين في #${a.channel || 'rules'}`,
    send_welcome: () => `إرسال ويلكم في #${a.channel || 'welcome'}`,
  };
  return (map[a.type] || (() => a.type))();
}

async function doAction(guild, a) {
  switch (a.type) {

    case 'color_role': {
      const role = guild.roles.cache.find(r => r.name.toLowerCase() === a.roleName?.toLowerCase());
      if (!role) throw new Error(`رتبة "${a.roleName}" غير موجودة`);
      await role.setColor(a.color);
      return `لون "${role.name}" → ${a.color}`;
    }

    case 'rename_role': {
      const role = guild.roles.cache.find(r => r.name.toLowerCase() === a.oldName?.toLowerCase());
      if (!role) throw new Error(`رتبة "${a.oldName}" غير موجودة`);
      await role.setName(a.newName);
      return `الرتبة "${a.oldName}" → "${a.newName}"`;
    }

    case 'create_role': {
      await guild.roles.create({ name: a.name, color: a.color || '#AAAAAA', hoist: a.hoist || false, mentionable: true });
      return `تم إنشاء رتبة "${a.name}"`;
    }

    case 'delete_role': {
      const role = guild.roles.cache.find(r => r.name.toLowerCase() === a.roleName?.toLowerCase());
      if (!role) throw new Error(`رتبة "${a.roleName}" غير موجودة`);
      if (['@everyone', 'Owner', 'Admin'].includes(role.name)) throw new Error('لا يمكن حذف هذه الرتبة');
      await role.delete();
      return `تم حذف رتبة "${a.roleName}"`;
    }

    case 'send_message': {
      const c = findChannel(guild, a.channel);
      if (!c) throw new Error(`قناة "${a.channel}" غير موجودة`);
      await c.send({ embeds: [makeEmbed(a.title || '📢 إعلان', a.message, 0x5865F2)] });
      return `تم الإرسال في #${a.channel}`;
    }

    case 'rename_channel': {
      const c = guild.channels.cache.find(ch => ch.name === a.oldName);
      if (!c) throw new Error(`قناة "${a.oldName}" غير موجودة`);
      await c.setName(a.newName);
      return `القناة "${a.oldName}" → "${a.newName}"`;
    }

    case 'setup_muted': {
      const mutedRole = await getOrMakeRole(guild, 'MUTED');
      let count = 0;
      for (const c of guild.channels.cache.values()) {
        if (c.type === ChannelType.GuildText || c.type === ChannelType.GuildVoice) {
          await c.permissionOverwrites.edit(mutedRole, {
            SendMessages: false, AddReactions: false, Speak: false,
          }).catch(() => {});
          count++;
          await delay(400);
        }
      }
      return `Muted مُعدّ في ${count} قناة`;
    }

    case 'send_rules': {
      const c = findChannel(guild, a.channel || 'rules');
      if (!c) throw new Error('قناة rules غير موجودة');
      await c.send({ embeds: [makeEmbed('📜 قوانين السيرفر',
        `**1️⃣ الاحترام المتبادل**\n> احترم جميع الأعضاء\n\n` +
        `**2️⃣ لا للتحرش**\n> أي تحرش = باند فوري\n\n` +
        `**3️⃣ لا للسبام**\n> لا رسائل متكررة أو إعلانات\n\n` +
        `**4️⃣ محتوى مناسب**\n> لا محتوى غير لائق\n\n` +
        `**5️⃣ الخصوصية**\n> لا تشارك معلومات الآخرين\n\n` +
        `**6️⃣ اتبع الإدارة**\n> قراراتنا نهائية\n\n` +
        `*⚠️ مخالفة = تحذير → ميوت → باند*`, 0xFF4444)] });
      return 'تم إرسال القوانين';
    }

    case 'send_welcome': {
      const c = findChannel(guild, a.channel || 'welcome');
      if (!c) throw new Error('قناة welcome غير موجودة');
      await c.send({ embeds: [makeEmbed('🍌 مرحباً في Safe Haven | آمن',
        `> أهلاً بك في مجتمعنا الآمن! 💛\n\n📋 اقرأ القوانين أولاً\n💬 تفاعل مع الأعضاء\n🤖 تكلم معي بالمنشن!\n\n*نحن سعداء بوجودك!* 🌟`, 0xFFD700)] });
      return 'تم إرسال رسالة الويلكم';
    }

    default:
      throw new Error(`نوع غير معروف: ${a.type}`);
  }
}

// ====================================================
// 🛡️ نظام مكافحة الرايدات
// ====================================================
async function checkAndHandleRaid(member) {
  if (!CONFIG.ANTI_RAID.enabled) return false;
  const now = Date.now();
  db.recentJoins.push({ id: member.id, time: now });
  db.recentJoins = db.recentJoins.filter(j => now - j.time < CONFIG.ANTI_RAID.window);

  const isRaid = db.recentJoins.length >= CONFIG.ANTI_RAID.threshold;

  if (isRaid && !db.raidMode) {
    db.raidMode = true;
    const alertCh = findChannel(member.guild, CONFIG.CHANNELS.STAFF) || findChannel(member.guild, CONFIG.CHANNELS.LOG);
    if (alertCh) {
      await alertCh.send({
        content: '@here',
        embeds: [makeEmbed('🚨 رايد محتمل!',
          `تم اكتشاف **${db.recentJoins.length} جوينات** في ثوان!\n🔒 وضع الحماية مفعّل أوتوماتيكياً\nاكتب \`!raidoff\` لإيقافه`,
          0xFF0000)]
      });
    }
    setTimeout(() => { db.raidMode = false; db.recentJoins = []; }, 30000);
  }
  return isRaid;
}

async function handleNewMember(member) {
  const ageMs = Date.now() - member.user.createdTimestamp;
  const ageDays = Math.floor(ageMs / 86400000);
  const isRaid = await checkAndHandleRaid(member);
  const isSuspect = ageDays < CONFIG.ANTI_RAID.minAge;

  if (isRaid && isSuspect) {
    if (CONFIG.ANTI_RAID.action === 'ban') await member.ban({ reason: '🛡️ Anti-Raid' });
    else await member.kick('🛡️ Anti-Raid');
    sendLog(member.guild, makeEmbed('🛡️ Anti-Raid', `${CONFIG.ANTI_RAID.action === 'ban' ? 'باند' : 'كيك'}: **${member.user.tag}**\nعمر الحساب: ${ageDays} يوم`, 0xFF0000));
    return;
  }

  // ويلكم عادي
  const wc = findChannel(member.guild, CONFIG.CHANNELS.WELCOME);
  if (wc) {
    const embed = makeEmbed(`👋 أهلاً ${member.user.username}!`,
      `مرحباً في **Safe Haven** 🍌\nأنت العضو رقم **${member.guild.memberCount}**!\n💛 اقرأ القوانين واستمتع!`,
      0xFFD700
    ).setThumbnail(member.user.displayAvatarURL({ dynamic: true }));
    if (isSuspect) embed.addFields({ name: '⚠️ تنبيه', value: `حساب جديد (${ageDays} يوم)` });
    await wc.send({ content: `${member}`, embeds: [embed] });
  }

  const newRole = await getOrMakeRole(member.guild, 'NEW').catch(() => null);
  if (newRole) await member.roles.add(newRole).catch(() => {});
  sendLog(member.guild, makeEmbed('✅ عضو جديد', `**${member.user.tag}**\nالحساب: ${ageDays} يوم${isSuspect ? ' ⚠️' : ''}`, 0x00FF7F));
}

// ====================================================
// 📈 الترقية التلقائية
// ====================================================
async function checkLevelUp(member, count) {
  try {
    if (count === CONFIG.LEVELS.MEMBER) {
      const role = await getOrMakeRole(member.guild, 'MEMBER');
      const nr = member.guild.roles.cache.find(r => r.name === CONFIG.ROLES.NEW.name);
      if (nr) await member.roles.remove(nr).catch(() => {});
      await member.roles.add(role).catch(() => {});
      const gc = findChannel(member.guild, CONFIG.CHANNELS.GENERAL);
      if (gc) gc.send({ embeds: [makeEmbed('⬆️ ترقية!', `${member} حصل على رتبة **Member** 🩷`, 0xFF69B4)] });
    }
    if (count === CONFIG.LEVELS.ACTIVE) {
      const role = await getOrMakeRole(member.guild, 'ACTIVE');
      await member.roles.add(role).catch(() => {});
      const gc = findChannel(member.guild, CONFIG.CHANNELS.GENERAL);
      if (gc) gc.send({ embeds: [makeEmbed('⬆️ ترقية!', `${member} حصل على رتبة **Active** ✨`, 0x00FF7F)] });
    }
  } catch (e) {}
}

// ====================================================
// 🎉 جيفاوي
// ====================================================
async function startGiveaway(channel, duration, winners, prize, author) {
  const endTime = Date.now() + duration;
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('giveaway_join').setLabel('🎉 شارك').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('giveaway_count').setLabel('0 مشارك').setStyle(ButtonStyle.Secondary).setDisabled(true),
  );
  const msg = await channel.send({
    embeds: [makeEmbed('🎉 مسابقة!',
      `**الجائزة:** ${prize}\n👑 **المنظم:** ${author}\n🏆 **الفائزون:** ${winners}\n⏰ **ينتهي:** <t:${Math.floor(endTime/1000)}:R>\n\n*اضغط 🎉 للمشاركة!*`,
      0xFFD700)],
    components: [row]
  });
  db.giveaways.set(msg.id, { prize, winners, endTime, channelId: channel.id, participants: new Set(), ended: false });
  setTimeout(() => endGiveaway(msg.id, channel.guild), duration);
}

async function endGiveaway(msgId, guild) {
  const g = db.giveaways.get(msgId);
  if (!g || g.ended) return;
  g.ended = true;
  const ch = guild.channels.cache.get(g.channelId);
  if (!ch) return;
  const parts = [...g.participants];
  if (!parts.length) return ch.send({ embeds: [makeEmbed('🎉 انتهت', '❌ لا مشاركين!', 0xFF4444)] });
  const pool = [...parts];
  const wins = [];
  for (let i = 0; i < Math.min(g.winners, pool.length); i++) {
    const idx = Math.floor(Math.random() * pool.length);
    wins.push(pool.splice(idx, 1)[0]);
  }
  ch.send({ embeds: [makeEmbed('🎉 انتهت المسابقة!', `**الجائزة:** ${g.prize}\n🏆 **الفائزون:** ${wins.map(id => `<@${id}>`).join(', ')}\n\nمبروك! 🎊`, 0x00FF7F)] });
}

// ====================================================
// 📨 الأوامر
// ====================================================
const COMMANDS = {

  // ===== الأمر الرئيسي: صيانة بالبروموت =====
  async do(msg, args) {
    if (!msg.member.permissions.has(PermissionsBitField.Flags.ManageGuild))
      return msg.reply('❌ للإدارة فقط!');
    if (!args.length) return msg.reply(
      '❌ اكتب طلبك بعد `!do`\n\n**أمثلة:**\n' +
      '`!do عدّل لون رتبة Member لوردي`\n' +
      '`!do أنشئ رتبة VIP باللون الذهبي`\n' +
      '`!do غيّر اسم رتبة Helper لـ Support`\n' +
      '`!do أرسل رسالة ترحيب في قناة general`\n' +
      '`!do أعد إعداد صلاحيات Muted`'
    );
    await runPrompt(msg.guild, args.join(' '), msg.channel);
  },

  async setup(msg) {
    if (!msg.member.permissions.has(PermissionsBitField.Flags.Administrator))
      return msg.reply('❌ للأدمن فقط!');
    await runPrompt(msg.guild, 'أعد إعداد السيرفر: أرسل القوانين في rules، أرسل ويلكم في welcome، وأعد صلاحيات Muted في كل القنوات', msg.channel);
  },

  // ===== AI =====
  async ai(msg, args) {
    if (!args.length) return msg.reply('❌ اكتب سؤالك: `!ai كيف حالك؟`');
    await msg.channel.sendTyping();
    const reply = await chatWithAI(msg.author.id, args.join(' '));
    msg.reply({ embeds: [makeEmbed('🤖 Safe Haven AI', reply, 0x5865F2)] });
  },

  async clearcache(msg) {
    db.aiSessions.delete(msg.author.id);
    msg.reply('✅ تم مسح سجل محادثتك مع الـ AI');
  },

  // ===== مودريشن =====
  async ban(msg, args) {
    if (!msg.member.permissions.has(PermissionsBitField.Flags.BanMembers)) return msg.reply('❌ ما عندك صلاحية!');
    const target = msg.mentions.members.first();
    if (!target) return msg.reply('❌ حدد عضو!');
    const reason = args.slice(1).join(' ') || 'لا يوجد سبب';
    await target.ban({ reason, deleteMessageSeconds: 86400 });
    msg.reply({ embeds: [makeEmbed('🔨 باند', `**${target.user.tag}**\nالسبب: ${reason}`, 0xFF4444)] });
    sendLog(msg.guild, makeEmbed('🔨 باند', `**العضو:** ${target.user.tag}\n**السبب:** ${reason}\n**بواسطة:** ${msg.author.tag}`, 0xFF4444));
  },

  async kick(msg, args) {
    if (!msg.member.permissions.has(PermissionsBitField.Flags.KickMembers)) return msg.reply('❌ ما عندك صلاحية!');
    const target = msg.mentions.members.first();
    if (!target) return msg.reply('❌ حدد عضو!');
    const reason = args.slice(1).join(' ') || 'لا يوجد سبب';
    await target.kick(reason);
    msg.reply({ embeds: [makeEmbed('👢 كيك', `**${target.user.tag}**\nالسبب: ${reason}`, 0xFF8C00)] });
    sendLog(msg.guild, makeEmbed('👢 كيك', `**العضو:** ${target.user.tag}\n**السبب:** ${reason}\n**بواسطة:** ${msg.author.tag}`, 0xFF8C00));
  },

  async mute(msg, args) {
    if (!msg.member.permissions.has(PermissionsBitField.Flags.ModerateMembers)) return msg.reply('❌ ما عندك صلاحية!');
    const target = msg.mentions.members.first();
    if (!target) return msg.reply('❌ حدد عضو!');
    const mutedRole = await getOrMakeRole(msg.guild, 'MUTED');
    await target.roles.add(mutedRole);
    const reason = args.slice(1).join(' ') || 'لا يوجد سبب';
    msg.reply({ embeds: [makeEmbed('🔇 ميوت', `**${target.user.tag}**\nالسبب: ${reason}`, 0x808080)] });
    sendLog(msg.guild, makeEmbed('🔇 ميوت', `**العضو:** ${target.user.tag}\n**السبب:** ${reason}\n**بواسطة:** ${msg.author.tag}`, 0x808080));
  },

  async unmute(msg) {
    if (!msg.member.permissions.has(PermissionsBitField.Flags.ModerateMembers)) return msg.reply('❌ ما عندك صلاحية!');
    const target = msg.mentions.members.first();
    if (!target) return msg.reply('❌ حدد عضو!');
    const mutedRole = msg.guild.roles.cache.find(r => r.name === 'Muted');
    if (mutedRole) await target.roles.remove(mutedRole).catch(() => {});
    msg.reply({ embeds: [makeEmbed('🔊 رُفع الميوت', `**${target.user.tag}**`, 0x00FF7F)] });
  },

  async warn(msg, args) {
    if (!msg.member.permissions.has(PermissionsBitField.Flags.ModerateMembers)) return msg.reply('❌ ما عندك صلاحية!');
    const target = msg.mentions.members.first();
    if (!target) return msg.reply('❌ حدد عضو!');
    const reason = args.slice(1).join(' ') || 'لا يوجد سبب';
    if (!db.warns.has(target.id)) db.warns.set(target.id, []);
    const warns = db.warns.get(target.id);
    warns.push({ reason, date: new Date().toLocaleDateString('ar'), by: msg.author.tag });
    msg.reply({ embeds: [makeEmbed('⚠️ تحذير', `**${target.user.tag}**\nالسبب: ${reason}\nالإجمالي: **${warns.length}**`, 0xFFD700)] });
    sendLog(msg.guild, makeEmbed('⚠️ تحذير', `**العضو:** ${target.user.tag}\n**السبب:** ${reason}\n**المجموع:** ${warns.length}`, 0xFFD700));
    if (warns.length >= 3) {
      const mr = await getOrMakeRole(msg.guild, 'MUTED');
      await target.roles.add(mr).catch(() => {});
      msg.channel.send({ embeds: [makeEmbed('🔇 ميوت تلقائي', `${target} وصل لـ 3 تحذيرات!`, 0xFF4444)] });
    }
  },

  async warns(msg) {
    const target = msg.mentions.members.first() || msg.member;
    const warns = db.warns.get(target.id) || [];
    msg.reply({ embeds: [makeEmbed(`⚠️ ${target.user.username}`,
      warns.length ? warns.map((w, i) => `**${i+1}.** ${w.reason} (${w.date})`).join('\n') : '✅ لا تحذيرات',
      0xFFD700)] });
  },

  async clearwarn(msg) {
    if (!msg.member.permissions.has(PermissionsBitField.Flags.Administrator)) return msg.reply('❌ للأدمن!');
    const target = msg.mentions.members.first();
    if (!target) return msg.reply('❌ حدد عضو!');
    db.warns.delete(target.id);
    msg.reply({ embeds: [makeEmbed('✅ مُسح', `تم مسح تحذيرات **${target.user.tag}**`, 0x00FF7F)] });
  },

  async purge(msg, args) {
    if (!msg.member.permissions.has(PermissionsBitField.Flags.ManageMessages)) return msg.reply('❌ ما عندك صلاحية!');
    const n = parseInt(args[0]);
    if (!n || n < 1 || n > 100) return msg.reply('❌ رقم 1-100');
    await msg.channel.bulkDelete(n + 1, true);
    const m = await msg.channel.send({ embeds: [makeEmbed('🗑️ حذف', `${n} رسالة محذوفة`, 0xFF8C00)] });
    setTimeout(() => m.delete().catch(() => {}), 3000);
  },

  // ===== رتب =====
  async addrole(msg, args) {
    if (!msg.member.permissions.has(PermissionsBitField.Flags.ManageRoles)) return msg.reply('❌ ما عندك صلاحية!');
    const target = msg.mentions.members.first();
    const roleName = args.slice(1).join(' ');
    if (!target || !roleName) return msg.reply('❌ `!addrole @عضو اسم الرتبة`');
    const role = msg.guild.roles.cache.find(r => r.name.toLowerCase() === roleName.toLowerCase());
    if (!role) return msg.reply(`❌ الرتبة "${roleName}" غير موجودة`);
    await target.roles.add(role);
    msg.reply({ embeds: [makeEmbed('✅', `${target} ← **${role.name}**`, 0x00FF7F)] });
  },

  async removerole(msg, args) {
    if (!msg.member.permissions.has(PermissionsBitField.Flags.ManageRoles)) return msg.reply('❌ ما عندك صلاحية!');
    const target = msg.mentions.members.first();
    const roleName = args.slice(1).join(' ');
    if (!target || !roleName) return msg.reply('❌ `!removerole @عضو اسم الرتبة`');
    const role = msg.guild.roles.cache.find(r => r.name.toLowerCase() === roleName.toLowerCase());
    if (!role) return msg.reply(`❌ الرتبة "${roleName}" غير موجودة`);
    await target.roles.remove(role);
    msg.reply({ embeds: [makeEmbed('✅', `أُزيلت **${role.name}** من ${target}`, 0xFF8C00)] });
  },

  // ===== حماية الرايد =====
  async raidmode(msg, args) {
    if (!msg.member.permissions.has(PermissionsBitField.Flags.Administrator)) return msg.reply('❌ للأدمن!');
    const on = args[0] === 'on';
    db.raidMode = on;
    if (!on) db.recentJoins = [];
    msg.reply({ embeds: [makeEmbed(on ? '🚨 وضع الرايد مفعّل' : '✅ وضع الرايد مُوقف', on ? 'الحسابات المشبوهة ستُكاك أوتوماتيك' : 'عاد للوضع الطبيعي', on ? 0xFF0000 : 0x00FF7F)] });
  },

  async raidoff(msg) {
    if (!msg.member.permissions.has(PermissionsBitField.Flags.Administrator)) return msg.reply('❌ للأدمن!');
    db.raidMode = false;
    db.recentJoins = [];
    msg.reply({ embeds: [makeEmbed('✅ وضع الرايد مُوقف', 'السيرفر عاد للوضع الطبيعي', 0x00FF7F)] });
  },

  // ===== جيفاوي =====
  async gstart(msg, args) {
    if (!msg.member.permissions.has(PermissionsBitField.Flags.ManageMessages)) return msg.reply('❌ ما عندك صلاحية!');
    const timeStr = args[0]; const winners = parseInt(args[1]) || 1;
    const prize = args.slice(2).join(' ') || 'جائزة مفاجئة';
    let dur = 0;
    if (timeStr?.includes('m')) dur = parseInt(timeStr) * 60000;
    else if (timeStr?.includes('h')) dur = parseInt(timeStr) * 3600000;
    else if (timeStr?.includes('d')) dur = parseInt(timeStr) * 86400000;
    else return msg.reply('❌ مثال: `!gstart 1h 1 نيترو` أو `!gstart 30m 3 جائزة`');
    await startGiveaway(msg.channel, dur, winners, prize, msg.author.username);
  },

  async gend(msg, args) {
    if (!args[0]) return msg.reply('❌ حدد ID الرسالة');
    await endGiveaway(args[0], msg.guild);
  },

  // ===== معلومات =====
  async userinfo(msg) {
    const t = msg.mentions.members.first() || msg.member;
    const count = db.messages.get(t.id) || 0;
    const warns = (db.warns.get(t.id) || []).length;
    const roles = t.roles.cache.filter(r => r.name !== '@everyone').map(r => r.toString()).join(' ') || 'لا يوجد';
    msg.reply({ embeds: [makeEmbed(`👤 ${t.user.username}`,
      `**ID:** ${t.id}\n**انضم:** <t:${Math.floor(t.joinedTimestamp/1000)}:R>\n**الحساب:** <t:${Math.floor(t.user.createdTimestamp/1000)}:R>\n**الرسائل:** ${count}\n**التحذيرات:** ${warns}\n**الرتب:** ${roles}`,
      t.displayColor || 0x5865F2
    ).setThumbnail(t.user.displayAvatarURL())] });
  },

  async serverinfo(msg) {
    const g = msg.guild;
    msg.reply({ embeds: [makeEmbed(`🏠 ${g.name}`,
      `**الأعضاء:** ${g.memberCount}\n**القنوات:** ${g.channels.cache.size}\n**الرتب:** ${g.roles.cache.size}\n**حماية الرايد:** ${db.raidMode ? '🚨 مفعّل' : '✅ طبيعي'}\n**أنشئ:** <t:${Math.floor(g.createdTimestamp/1000)}:R>`,
      0x5865F2).setThumbnail(g.iconURL())] });
  },

  async stats(msg) {
    const count = db.messages.get(msg.author.id) || 0;
    const warns = (db.warns.get(msg.author.id) || []).length;
    msg.reply({ embeds: [makeEmbed('📊 إحصائياتك', `**رسائلك:** ${count}\n**تحذيراتك:** ${warns}\n**رتبتك:** ${msg.member.roles.highest}`, 0x5865F2)] });
  },

  async ping(msg) {
    msg.reply({ embeds: [makeEmbed('🏓 Pong!', `⚡ **${client.ws.ping}ms**`, 0x00FF7F)] });
  },

  async help(msg) {
    msg.reply({ embeds: [makeEmbed('📋 أوامر Safe Haven Bot v2.0',
      `**🧠 AI (الجديد!):**\n` +
      `\`!ai سؤالك\` أو \`@البوت\` - محادثة ذكية\n` +
      `\`!clearcache\` - مسح سجل المحادثة\n\n` +
      `**⚙️ صيانة بالبروموت (الجديد!):**\n` +
      `\`!do عدّل لون رتبة Member لوردي\`\n` +
      `\`!do أنشئ رتبة VIP باللون الذهبي\`\n` +
      `\`!do أرسل إعلان في general\`\n` +
      `\`!do أعد إعداد Muted\`\n\n` +
      `**🛡️ مودريشن:**\n` +
      `\`!ban !kick !mute !unmute !warn !warns !clearwarn !purge\`\n\n` +
      `**🎭 رتب:**\n\`!addrole @عضو الرتبة\` / \`!removerole\`\n\n` +
      `**🚨 رايد:**\n\`!raidmode on/off\` / \`!raidoff\`\n\n` +
      `**🎉 جيفاوي:**\n\`!gstart 1h 1 الجائزة\` / \`!gend ID\`\n\n` +
      `**📊 معلومات:**\n\`!userinfo !serverinfo !stats !ping\`\n\n` +
      `**⚙️ إعداد:**\n\`!setup\` - إعداد السيرفر كامل`,
      0x5865F2)] });
  },
};

// ====================================================
// 📡 أحداث
// ====================================================
client.on('guildMemberAdd', handleNewMember);

client.on('guildMemberRemove', member => {
  sendLog(member.guild, makeEmbed('❌ غادر', `**${member.user.tag}** (${member.id})`, 0xFF4444));
});

client.on('messageDelete', msg => {
  if (msg.author?.bot || !msg.guild) return;
  sendLog(msg.guild, makeEmbed('🗑️ رسالة محذوفة',
    `**الكاتب:** ${msg.author?.tag}\n**القناة:** ${msg.channel}\n**النص:** ${msg.content?.slice(0, 400) || '(بدون نص)'}`, 0xFF8C00));
});

client.on('messageCreate', async msg => {
  if (msg.author.bot || !msg.guild) return;

  // عداد
  const count = (db.messages.get(msg.author.id) || 0) + 1;
  db.messages.set(msg.author.id, count);
  await checkLevelUp(msg.member, count).catch(() => {});

  // منشن = AI
  if (msg.mentions.has(client.user)) {
    const text = msg.content.replace(`<@${client.user.id}>`, '').trim();
    if (text) {
      await msg.channel.sendTyping();
      const reply = await chatWithAI(msg.author.id, text);
      return msg.reply({ embeds: [makeEmbed('🤖 Safe Haven AI', reply, 0x5865F2)] });
    }
  }

  if (!msg.content.startsWith(CONFIG.PREFIX)) return;
  const args = msg.content.slice(CONFIG.PREFIX.length).trim().split(/\s+/);
  const cmd = args.shift().toLowerCase();
  if (COMMANDS[cmd]) {
    try { await COMMANDS[cmd](msg, args); }
    catch (e) { console.error(`[${cmd}]`, e.message); msg.reply(`❌ ${e.message}`).catch(() => {}); }
  }
});

client.on('interactionCreate', async interaction => {
  if (!interaction.isButton()) return;
  if (interaction.customId === 'giveaway_join') {
    const g = db.giveaways.get(interaction.message.id);
    if (!g || g.ended) return interaction.reply({ content: '❌ المسابقة انتهت!', ephemeral: true });
    if (g.participants.has(interaction.user.id)) {
      g.participants.delete(interaction.user.id);
      return interaction.reply({ content: '❌ تم إلغاء مشاركتك', ephemeral: true });
    }
    g.participants.add(interaction.user.id);
    interaction.reply({ content: `✅ تم تسجيلك! المشاركون: **${g.participants.size}**`, ephemeral: true });
  }
});

// ====================================================
// 🚀 تشغيل
// ====================================================
client.once('ready', () => {
  console.log(`✅ Safe Haven Bot v2.0 | ${client.user.tag}`);
  client.user.setActivity('!help | !do | @me', { type: 3 });
});

client.login(process.env.DISCORD_TOKEN);
