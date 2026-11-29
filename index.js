require('dotenv').config();
const { Client, Events, GatewayIntentBits, MessageFlags, REST, Routes, SlashCommandBuilder } = require('discord.js');

const CACHE_MS = 60 * 60 * 1000;
const CODE_RE = /^[A-Z]{3}$/;
const EPHEMERAL = { flags: MessageFlags.Ephemeral };
const cache = new Map();

async function getRates(base) {
  const hit = cache.get(base);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.rates;
  const res = await fetch(`https://open.er-api.com/v6/latest/${base}`, { signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (data.result !== 'success' || !data.rates) throw new Error('bad response');
  cache.set(base, { at: Date.now(), rates: data.rates });
  return data.rates;
}

const commands = [
  new SlashCommandBuilder()
    .setName('convert')
    .setDescription('تحويل مبلغ بين عملتين بأسعار تقريبية')
    .addNumberOption((o) => o.setName('amount').setDescription('المبلغ').setMinValue(0).setMaxValue(1_000_000_000).setRequired(true))
    .addStringOption((o) => o.setName('from').setDescription('العملة الأصلية مثل USD').setMinLength(3).setMaxLength(3).setRequired(true))
    .addStringOption((o) => o.setName('to').setDescription('العملة الهدف مثل SAR').setMinLength(3).setMaxLength(3).setRequired(true)),
].map((c) => c.toJSON());

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once(Events.ClientReady, async (c) => {
  console.log(`Logged in as ${c.user.tag}`);
  const rest = new REST().setToken(process.env.DISCORD_TOKEN);
  const route = process.env.GUILD_ID
    ? Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID)
    : Routes.applicationCommands(process.env.CLIENT_ID);
  await rest.put(route, { body: commands });
  console.log('Slash commands registered');
});

client.on(Events.InteractionCreate, async (i) => {
  if (!i.isChatInputCommand() || i.commandName !== 'convert') return;
  const amount = i.options.getNumber('amount', true);
  const from = i.options.getString('from', true).trim().toUpperCase();
  const to = i.options.getString('to', true).trim().toUpperCase();
  if (!CODE_RE.test(from) || !CODE_RE.test(to)) {
    return i.reply({ content: 'رمز العملة لازم يكون 3 أحرف مثل USD.', ...EPHEMERAL });
  }
  await i.deferReply();
  try {
    const rates = await getRates(from);
    if (!Object.hasOwn(rates, to)) return await i.editReply(`ما لقيت العملة ${to}.`);
    return await i.editReply(`${amount} ${from} = ${(amount * rates[to]).toFixed(2)} ${to}`);
  } catch (err) {
    console.error('Currency lookup failed:', err.message);
    return i.editReply('تعذّر جلب أسعار الصرف الآن.');
  }
});

if (!process.env.DISCORD_TOKEN) throw new Error('ضع DISCORD_TOKEN في ملف .env');
client.login(process.env.DISCORD_TOKEN);
