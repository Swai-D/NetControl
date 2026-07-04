const { routerCmd } = require('./routerAuth');
const { pingHost } = require('./pingService');
const deviceStore = require('./deviceStore');

// Each tool: JSON-schema style definition (works across all providers with
// small reshaping) + whether it changes router state (destructive = needs
// user confirmation before actually running).

const TOOLS = [
  {
    name: 'get_network_status',
    description: 'Pata hali ya sasa ya mtandao — operator, network type (4G/5G), uptime, SIM status.',
    parameters: { type: 'object', properties: {}, required: [] },
    destructive: false,
    run: async (args, req) => await routerCmd(113, req),
  },
  {
    name: 'get_signal_strength',
    description: 'Pata nguvu ya signal ya sasa — RSRP, SINR, RSRQ, band, WAN IP, traffic rates.',
    parameters: { type: 'object', properties: {}, required: [] },
    destructive: false,
    run: async (args, req) => await routerCmd(133, req),
  },
  {
    name: 'get_connected_devices',
    description: 'Orodha ya vifaa vyote vilivyounganishwa kwenye mtandao (WiFi na waya), pamoja na MAC, IP, hostname.',
    parameters: { type: 'object', properties: {}, required: [] },
    destructive: false,
    run: async (args, req) => {
      const data = await routerCmd(223, req);
      return { devices: data.dhcp_list_info || data.dhcp_list || [] };
    },
  },
  {
    name: 'get_data_quota',
    description: 'Pata taarifa za kiasi cha data kilichotumika mwezi huu na kiwango cha juu (quota).',
    parameters: { type: 'object', properties: {}, required: [] },
    destructive: false,
    run: async (args, req) => await routerCmd(337, req),
  },
  {
    name: 'ping_host',
    description: 'Piga ping kwa jina la tovuti au IP kuangalia muunganisho na kasi ya majibu.',
    parameters: { type: 'object', properties: { host: { type: 'string', description: 'Hostname au IP, mfano: google.com' } }, required: ['host'] },
    destructive: false,
    run: async (args) => await pingHost(args.host),
  },
  {
    name: 'block_device',
    description: 'Zuia kifaa kisiweze kutumia mtandao, kwa kutumia MAC address yake.',
    parameters: { type: 'object', properties: { mac: { type: 'string', description: 'MAC address ya kifaa' } }, required: ['mac'] },
    destructive: true,
    run: async (args, req) => {
      const data = await routerCmd(23, req, { method: 'POST', mac_filter_enable: '1', mac_filter_policy: '0', mac_filter_list: args.mac });
      if (data.success !== false) deviceStore.markBlocked(args.mac);
      return data;
    },
  },
  {
    name: 'unblock_device',
    description: 'Ondoa zuio kwenye kifaa (MAC address).',
    parameters: { type: 'object', properties: { mac: { type: 'string' } }, required: ['mac'] },
    destructive: true,
    run: async (args) => { deviceStore.markUnblocked(args.mac); return { success: true }; },
  },
  {
    name: 'reboot_router',
    description: 'Anzisha upya router (reboot). Muunganisho wote utakatika kwa muda.',
    parameters: { type: 'object', properties: {}, required: [] },
    destructive: true,
    run: async (args, req) => await routerCmd(99, req, { method: 'POST' }),
  },
  {
    name: 'set_band_lock',
    description: 'Funga mtandao kutumia band/frequency maalum tu (mfano: LTE band 3, au 5G band n78).',
    parameters: { type: 'object', properties: {
      lte_band: { type: 'string', description: 'Comma-separated LTE bands, mfano "3,7"' },
      nr_band:  { type: 'string', description: 'Comma-separated 5G NR bands, mfano "78"' },
    }, required: [] },
    destructive: true,
    run: async (args, req) => await routerCmd(161, req, { method: 'POST', ...(args.lte_band && { lte_band: args.lte_band }), ...(args.nr_band && { nr_band: args.nr_band }) }),
  },
  {
    name: 'send_ussd',
    description: 'Tuma USSD code kwa operator (mfano kuangalia balance: *149#).',
    parameters: { type: 'object', properties: { code: { type: 'string' } }, required: ['code'] },
    destructive: true,
    run: async (args, req) => await routerCmd(350, req, { method: 'POST', ussd_string: args.code }),
  },
  {
    name: 'send_sms',
    description: 'Tuma SMS kwa namba ya simu.',
    parameters: { type: 'object', properties: { phone: { type: 'string' }, msg: { type: 'string' } }, required: ['phone', 'msg'] },
    destructive: true,
    run: async (args, req) => await routerCmd(13, req, { method: 'POST', phoneNumber: args.phone, msg: args.msg }),
  },
  {
    name: 'set_network_mode',
    description: 'Badilisha network mode. mode: 1=Auto, 2=4G-only, 3=3G-only, 4=2G-only, 5=5G-only.',
    parameters: { type: 'object', properties: { mode: { type: 'integer', enum: [1,2,3,4,5] } }, required: ['mode'] },
    destructive: true,
    run: async (args, req) => await routerCmd(218, req, { method: 'POST', networkMode: String(args.mode) }),
  },
];

function getToolSchemas() {
  return TOOLS.map(({ name, description, parameters }) => ({ name, description, parameters }));
}

function getTool(name) {
  return TOOLS.find(t => t.name === name);
}

async function executeTool(name, args, req) {
  const tool = getTool(name);
  if (!tool) throw new Error(`Tool "${name}" haipo`);
  return await tool.run(args || {}, req);
}

module.exports = { TOOLS, getToolSchemas, getTool, executeTool };