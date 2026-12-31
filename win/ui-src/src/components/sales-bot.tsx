import { useEffect, useMemo, useRef, useState } from "react";
import { X, Send, Sparkles, Loader2, Check } from "lucide-react";
import { Link, useRouterState } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { useSupport } from "./support-drawer";
import { randomId } from "@/lib/id";
import { EarlyReservationDialog, useBetaReservation } from "./early-reservation-dialog";
import { useI18n } from "@/lib/i18n";

/**
 * 阿娇 — 右下角客服。到哪页就介绍哪页；答问优先本页口径，再回全局。
 */
interface Msg {
  id: string;
  role: "bot" | "user";
  content: string;
  cta?: { label: string; kind: "plans" | "support" | "topup" | "ailab" | "voicelab" | "medialab" | "reserve" }[];
}

type Reply = { keys: string[]; text: string; textEn?: string; cta?: Msg["cta"] };

type PageGuide = {
  id: string;
  test: (path: string) => boolean;
  label: string;
  labelEn?: string;
  opener: string;
  openerEn?: string;
  chips: string[];
  replies: Reply[];
  cta?: Msg["cta"];
};

/** Returns the reply text for the active UI language, falling back to the Chinese script if no translation exists yet. */
function replyText(r: { text: string; textEn?: string }, zhUi: boolean) {
  return zhUi ? r.text : (r.textEn ?? r.text);
}

const CHIP_I18N: Record<string, string> = {
  对方语言: "chat.recv_lang",
  人设: "chat.persona",
  记忆: "ajiao.chip.memory",
  会员套餐: "ajiao.chip.plans",
  钱包三格: "ajiao.chip.wallet3",
  怎么扣字符: "ajiao.chip.chars",
  "1M是多少": "ajiao.chip.1m",
  发送前预览: "chat.preview",
  回译核对: "bridge.preview_back",
  人设怎么用: "ajiao.chip.persona_how",
  联系人台账: "ajiao.chip.ledger",
  语气怎么选: "ajiao.chip.tone",
  人设上限: "ajiao.chip.persona_limit",
  话术库: "ajiao.chip.scripts",
  长期记忆: "ajiao.chip.long_memory",
  USDT: "ajiao.chip.usdt",
  怎么导入: "ajiao.chip.how_import",
  和台账区别: "ajiao.chip.vs_ledger",
  怎么用: "ajiao.chip.how_to_use",
  和底库区别: "ajiao.chip.vs_contact_db",
  子账号上限: "ajiao.chip.subaccount_limit",
  "怎么配 Key": "ajiao.chip.how_set_key",
  克隆步骤: "ajiao.chip.clone_steps",
  "怎么配 Token": "ajiao.chip.how_set_token",
  语音克隆: "ajiao.chip.voice_clone",
  收不收密码: "ajiao.chip.no_password",
  安全说明: "ajiao.chip.security_info",
  翻译怎么用: "ajiao.chip.translate_how",
};

function ctaText(
  c: NonNullable<Msg["cta"]>[number],
  t: (key: string, fallback?: string) => string,
) {
  if (c.kind === "support") return t("ajiao.cta_support", "联系客服");
  if (c.kind === "plans") return t("ajiao.cta_plans", "查看会员套餐");
  if (c.kind === "topup") return t("ajiao.cta_topup", "打开充值");
  if (c.kind === "voicelab") return t("ajiao.cta_voicelab");
  if (c.kind === "medialab") return t("ajiao.cta_medialab");
  if (c.kind === "ailab") return t("ajiao.cta_ailab");
  if (c.kind === "reserve") return t("ajiao.cta_reserve");
  return c.label;
}

const PAGE_GUIDES: PageGuide[] = [
  {
    id: "translate",
    test: (p) => p.startsWith("/translate"),
    label: "翻译",
    labelEn: "Translate",
    opener:
      "你在「翻译」。左边贴原文，右边出译文；可调语气。点译文句子可「回译核对」（另扣字符，不发送）。需要我讲怎么扣字符，还是怎么换语气？",
    openerEn:
      "You're on Translate. Paste the source text on the left, the translation appears on the right; tone is adjustable. Click a translated sentence to Back-translate check (an extra character charge, nothing is sent). Want to know how characters are billed, or how to change tone?",
    chips: ["怎么扣字符", "回译核对", "语气怎么选", "会员套餐"],
    replies: [
      {
        keys: ["回译", "反母", "核对"],
        text: "回译核对：把译文再译回母语，只给你验语气/专有名词，不发给对方。按被回译那段字符另扣一次。",
        textEn: "Back-translate check: translates the output back into your native language so you can verify tone/terms — nothing is sent to the other party. An extra charge applies for the segment re-translated.",
      },
      {
        keys: ["语气", "正式", "随意"],
        text: "翻译页可选手册语气（正式/自然/随意等），只影响译文语域，不是 Bridge 里的完整人设。",
        textEn: "The Translate page offers preset tones (formal/natural/casual, etc.) that only affect the register of the translation — it's not the full persona system used in Bridge.",
      },
      {
        keys: ["扣", "字符", "计费"],
        text: "正译按输入字符扣；回译按被回译那段另扣。同一次请求不按输出再扣。会员中心有「字符如何扣除」。",
        textEn: "Forward translation bills by input characters; back-translation bills separately for the segment re-translated. Output is never billed again for the same request. See \"How characters are billed\" in the Member Center.",
        cta: [{ label: "查看会员套餐", kind: "plans" }],
      },
    ],
    cta: [{ label: "查看会员套餐", kind: "plans" }],
  },
  {
    id: "bridge",
    test: (p) => p.startsWith("/bridge"),
    label: "真实桥接",
    labelEn: "Real Bridge",
    opener:
      "你在「真实桥接」。选联系人 → 用人设写回复 → 预览：左/上是你的母语，右/下是对方将收到。可点「回译核对」。联系人台账在旁边入口。要听流程还是人设？",
    openerEn:
      "You're on Real Bridge. Pick a contact → draft with a persona → preview: left/top is your language, right/bottom is what they will receive. Use Back-translate to check. Contact ledger is the side entry. Ask about the flow or personas.",
    chips: ["发送前预览", "回译核对", "人设怎么用", "联系人台账"],
    replies: [
      {
        keys: ["预览", "发送前"],
        text: "发送前预览：核对对方将收到的译文后再确认发送。Alt+Enter 也可直接发。预览框长文在框内滚动，不破边。",
        textEn: "Preview before sending: check the translation the other party will receive before confirming. Alt+Enter also sends directly. Long text scrolls inside the preview box without breaking the layout.",
      },
      {
        keys: ["人设", "话术"],
        text: "人设决定回复语气；换人设后预览/发送会按新人设。话术库可点选填入输入框。",
        textEn: "Persona sets the tone of your replies; switching persona changes preview/send output right away. Pick from the script library to fill the input box.",
      },
      {
        keys: ["台账", "进度"],
        text: "「联系人台账」是本地进度演示（填原因→验收→进度），不是企业号码底库。企业底库在「号码底库 /contact」。",
        textEn: "\"Contact ledger\" is a local progress demo (reason → sign-off → progress), not the enterprise number database. The enterprise database lives at \"Contact database\" (/contact).",
      },
      {
        keys: ["回译", "反母", "核对"],
        text: "回译核对：把对方将收到的译文再译回母语，只给你验货，不发送；按日文那段另扣字符。",
        textEn: "Back-translate check: translates what the other party will receive back into your native language for verification only — nothing is sent; an extra charge applies for the segment re-translated.",
      },
    ],
    cta: [{ label: "查看会员套餐", kind: "plans" }],
  },
  {
    id: "chat",
    test: (p) => p.startsWith("/chat"),
    label: "模拟对话",
    labelEn: "Simulated Chat",
    opener:
      "你在「模拟对话」。没接软件时自己建/养客户、粘贴进来，AI 拟长期回复，复制回对面发。不是实验室闲聊。",
    openerEn:
      "You're on Simulated Chat. For apps that aren't connected: create/nurture contacts yourself, paste in, let AI draft lasting replies, copy back to send. Not lab small talk.",
    chips: ["对方语言", "人设", "记忆", "会员套餐"],
    replies: [
      {
        keys: ["记忆", "长期"],
        text: "长期记忆不是每轮塞全文。正确是：人设摘要 + 最近几轮 + 检索几条关键记忆，避免扫死上下文。",
        textEn: "Long-term memory isn't dumping the full transcript every turn. The right approach: a persona summary + the last few turns + a few retrieved key memories, so the context window doesn't blow up.",
      },
    ],
  },
  {
    id: "personas",
    test: (p) => p.startsWith("/personas"),
    label: "人设",
    labelEn: "Personas",
    opener:
      "你在「人设」页。可建背景说明与话术。档位上限：免费 1 · 初级 3 · 中级 5 · 高级 8；官方创建也会硬拦。要听上限还是怎么写背景？",
    openerEn:
      "You're on Personas. Create background notes and scripts here. Plan limits: Free 1 · Starter 3 · Pro 5 · Premium 8 — the backend enforces this too. Want to know the limits or how to write a good background?",
    chips: ["人设上限", "话术库", "长期记忆", "会员套餐"],
    replies: [
      {
        keys: ["上限", "几个", "多少"],
        text: "人设上限：免费 1 / 初级 3 / 中级 5 / 高级 8。超限前端与官方接口都应 403。",
        textEn: "Persona limits: Free 1 / Starter 3 / Pro 5 / Premium 8. Both the frontend and the backend should return 403 past the limit.",
      },
      {
        keys: ["记忆", "长期"],
        text: "人设档案可写长，但调用时要压缩：摘要 + 检索关键记忆，不要每轮全贴。",
        textEn: "Persona profiles can be long, but at call time they should be compressed: a summary plus retrieved key memories — don't paste everything every turn.",
      },
    ],
    cta: [{ label: "查看会员套餐", kind: "plans" }],
  },
  {
    id: "plans",
    test: (p) => p.startsWith("/plans") || p.startsWith("/billing"),
    label: "会员中心",
    labelEn: "Member Center",
    opener:
      "你在「会员中心」。上面是钱包（余额可兑字符；可用字符才扣 API）；下面是四档套餐与字符包。字符怎么扣、钱包三格含义都可以问我。",
    openerEn:
      "You're on Member Center. Wallet is above (balance converts to characters; API spends available characters). Four plans and character packs are below. Ask how characters are billed or what the three wallet figures mean.",
    chips: ["钱包三格", "怎么扣字符", "1M是多少", "USDT"],
    replies: [
      {
        keys: ["钱包", "余额", "可用", "可兑"],
        text: "钱包余额=可兑成字符的钱；可兑字符=兑换入账后才可扣；可用字符=会员+已兑，API 扣这里。会员字符不够时用余额兑换再扣。",
        textEn: "Wallet balance = money that can be converted into characters; convertible characters = added to your account after conversion, then spendable; available characters = plan characters + converted characters, this is what the API spends. When plan characters run low, convert balance and spend from there.",
      },
      {
        keys: ["1m", "1M", "万", "字符包", "50k", "200k"],
        text: "K=千，M=百万。例：1M=1,000,000 字符=100 万字符。字符包直接加「可用字符」。",
        textEn: "K = thousand, M = million. Example: 1M = 1,000,000 characters. Character packs add directly to \"available characters\".",
      },
      {
        keys: ["扣", "计费", "回译"],
        text: "正译按输入扣；回译按被回译那段另扣。同一次请求不按输出再扣。详见本页「字符如何扣除」。",
        textEn: "Forward translation bills by input; back-translation bills separately for the re-translated segment. Output is never billed again for the same request. See \"How characters are billed\" on this page.",
      },
      {
        keys: ["usdt", "USDT", "支付", "充值"],
        text: "可选 USDT / Stripe / 支付宝 / 微信。选套餐后按提示转账并提交 TxID。不硬推某一种。",
        textEn: "USDT / Stripe / Alipay / WeChat Pay are all supported. After picking a plan, follow the prompts to transfer and submit your TxID. We don't push any single method.",
        cta: [{ label: "打开充值", kind: "topup" }],
      },
    ],
    cta: [{ label: "打开充值", kind: "topup" }, { label: "联系客服", kind: "support" }],
  },
  {
    id: "contact",
    test: (p) => p.startsWith("/contact"),
    label: "号码底库",
    labelEn: "Contact database",
    opener:
      "你在「企业号码底库」。可导入/筛选/跟进销售流程。这与 Bridge 旁的「联系人台账」不是同一套：底库是业务库，台账是进度演示。",
    openerEn:
      "You're on the enterprise contact database. Import/filter/follow up on the sales pipeline here. This is different from \"Contact ledger\" next to Bridge — the database is the business list, the ledger is a progress demo.",
    chips: ["怎么导入", "和台账区别", "会员套餐"],
    replies: [
      {
        keys: ["台账", "区别"],
        text: "号码底库=/contact 企业库；联系人台账=/customer-ledger 本地进度表。别混、别硬链死。",
        textEn: "Contact database (/contact) = the enterprise list; Contact ledger (/customer-ledger) = a local progress table. Don't mix the two up or hardcode a link between them.",
      },
    ],
  },
  {
    id: "ledger",
    test: (p) => p.startsWith("/customer-ledger"),
    label: "联系人台账",
    labelEn: "Contact ledger",
    opener:
      "你在「联系人台账 · 进度表」。本地演示：填原因 → 验收 → 看进度。不是真实业务字段库，也不是企业底库。",
    openerEn:
      "You're on Contact ledger · progress table. A local demo: fill in a reason → sign off → track progress. It's not a real business data store, nor the enterprise contact database.",
    chips: ["怎么用", "和底库区别"],
    replies: [
      {
        keys: ["底库", "区别", "contact"],
        text: "台账=进度演示；企业底库在 /contact。台账数据在本机 localStorage。",
        textEn: "Ledger = progress demo; the enterprise database is at /contact. Ledger data lives in local browser storage (localStorage).",
      },
    ],
  },
  {
    id: "accounts",
    test: (p) => p.startsWith("/accounts"),
    label: "账号运营",
    labelEn: "Account ops",
    opener:
      "你在「账号运营」。人设/设备/子账号等按会员档位。子账号：中级 2 · 高级 5；免费/初级为 0。",
    openerEn:
      "You're on Account ops. Personas/devices/sub-accounts are governed by your plan tier. Sub-accounts: Pro 2 · Premium 5; Free/Starter get 0.",
    chips: ["子账号上限", "人设上限", "会员套餐"],
    replies: [
      {
        keys: ["子账号", "子账户"],
        text: "子账号上限：免费/初级 0 · 中级 2 · 高级 5。官方创建超限应 403。",
        textEn: "Sub-account limits: Free/Starter 0 · Pro 2 · Premium 5. The backend should return 403 past the limit.",
      },
      {
        keys: ["人设", "上限"],
        text: "人设上限：免费 1 / 初级 3 / 中级 5 / 高级 8。",
        textEn: "Persona limits: Free 1 / Starter 3 / Pro 5 / Premium 8.",
      },
    ],
    cta: [{ label: "查看会员套餐", kind: "plans" }],
  },
  {
    id: "voicelab",
    test: (p) => p.startsWith("/voice-lab"),
    label: "语音克隆",
    labelEn: "Voice cloning",
    opener:
      "你在「语音克隆」（ElevenLabs）。平台已配 Key 可刷新音色；也可自备 Key（只存本机）。配音与翻译分开。",
    openerEn:
      "You're on Voice cloning (ElevenLabs). If the platform key is set up you can refresh voices right away; you can also bring your own key (stored locally only). Voiceover is separate from translation.",
    chips: ["怎么配 Key", "克隆步骤", "会员套餐"],
    replies: [
      {
        keys: ["key", "Key", "密钥"],
        text: "平台 Key 就绪可直接用；自备 Key 粘贴保存，只存本机浏览器，不出库。",
        textEn: "If the platform key is ready you can use it directly; a bring-your-own key is pasted and saved locally in your browser only, never uploaded.",
        cta: [{ label: "打开语音实验室", kind: "voicelab" }],
      },
    ],
    cta: [{ label: "打开语音实验室", kind: "voicelab" }],
  },
  {
    id: "medialab",
    test: (p) => p.startsWith("/media-lab"),
    label: "影像换脸",
    labelEn: "Media / face swap",
    opener:
      "你在「影像换脸」。按页内教程配 Replicate Token；仅处理你有权使用的肖像。配音请去语音克隆。",
    openerEn:
      "You're on Media / face swap. Follow the in-page guide to set up your Replicate Token; only process portraits you have rights to use. For voiceover, go to Voice cloning.",
    chips: ["怎么配 Token", "会员套餐"],
    replies: [],
    cta: [{ label: "打开影像实验室", kind: "medialab" }],
  },
  {
    id: "ailab",
    test: (p) => p.startsWith("/ai-lab"),
    label: "AI 实验室",
    labelEn: "AI Lab",
    opener: "你在「AI 实验室」。试模型与上游能力；正式跨境对话请回翻译/桥接。",
    openerEn: "You're on AI Lab. Try out models and upstream capabilities here; for real cross-border conversations, go back to Translate or Bridge.",
    chips: ["会员套餐", "语音克隆"],
    replies: [],
    cta: [{ label: "去 AI 实验室", kind: "ailab" }],
  },
  {
    id: "apps",
    test: (p) => p.startsWith("/apps"),
    label: "软件接入",
    labelEn: "Software integrations",
    opener:
      "你在「软件接入」。只走官方 OAuth/二维码，不收聊天软件登录密码。未开通入口的不会展示。",
    openerEn:
      "You're on Software integrations. We only use official OAuth/QR flows and never collect chat-app login passwords. Apps without an enabled entry point aren't shown.",
    chips: ["收不收密码", "会员套餐"],
    replies: [
      {
        keys: ["密码"],
        text: "不收、不存平台登录密码。只开官方授权窗口。",
        textEn: "We never collect or store platform login passwords. Only official authorization windows are used.",
      },
    ],
  },
  {
    id: "home",
    test: (p) => p === "/" || p === "",
    label: "产品首页",
    labelEn: "Home",
    opener:
      "你在产品首页。翻译是功能，先守安全。需要看会员、进翻译/桥接，还是先看安全说明？",
    openerEn:
      "You're on the homepage. Translation is a feature, but security comes first. Want to check plans, jump into Translate/Bridge, or read the security notes first?",
    chips: ["会员套餐", "安全说明", "翻译怎么用"],
    replies: [],
    cta: [
      { label: "查看会员套餐", kind: "plans" },
      { label: "联系客服", kind: "support" },
    ],
  },
];

const GLOBAL_REPLIES: Reply[] = [
  {
    keys: ["体验", "试用", "领取", "体验券", "pro体验", "7天"],
    text: "没有一键领 Pro 体验券。请走「预约公测」：登记邮箱，公测上线发通知，并附 10,000 字符礼包码（与首页/套餐页同一口径）。",
    textEn: "There's no one-click Pro trial voucher. Please use \"Reserve early beta\": register your email, get notified at beta launch along with a 10,000-character gift code (same terms as the homepage/plans page).",
    cta: [{ label: "预约公测优惠", kind: "reserve" }, { label: "查看会员套餐", kind: "plans" }],
  },
  {
    keys: ["价格", "多少", "费用", "price", "cost", "plans", "套餐", "会员"],
    text: "官方四档会员如下 👇\n· 免费版 $0 · 每天 100 条（单条另有字数上限），体验翻译\n· 初级 $20 · 50 万字符永久有效 · 翻译 · 3 人设\n· 中级 $60 · 150 万字符 · 翻译 · 2 子账号\n· 高级 $99 · 260 万字符 · 翻译 · 5 子账号\n会员只含翻译字符和产品功能，字符永不清零。",
    textEn: "Official plans 👇\n· Free $0 · 100 messages/day (with a per-message length cap), try translation\n· Starter $20 · 500,000 characters, no expiry · Translate · 3 personas\n· Pro $60 · 1,500,000 characters · Translate · 2 sub-accounts\n· Premium $99 · 2,600,000 characters · Translate · 5 sub-accounts\nPlans only cover translation characters and product features; characters never expire.",
    cta: [{ label: "查看会员套餐", kind: "plans" }, { label: "预约公测优惠", kind: "reserve" }],
  },
  {
    keys: ["图片", "图像", "画图", "换脸", "视频换脸", "image", "midjourney", "flux", "sora", "faceswap"],
    text: "影像方向 🎨\n· 图片/视频换脸 → 打开「影像换脸」页，按保姆教程添加 Replicate Token（一次添加）\n· 可改模型 ID；配音请用「语音克隆」ElevenLabs\n· 仅处理你有权使用的肖像素材",
    textEn: "For media 🎨\n· Image/video face swap → open \"Media / face swap\" and follow the step-by-step guide to add your Replicate Token (one-time setup)\n· Model ID is configurable; for voiceover use \"Voice cloning\" (ElevenLabs)\n· Only process portrait material you have the rights to use",
    cta: [
      { label: "打开影像实验室", kind: "medialab" },
      { label: "去 AI 实验室", kind: "ailab" },
    ],
  },
  {
    keys: ["语音", "克隆", "配音", "tts", "voice", "elevenlabs", "拟声"],
    text: "语音克隆 🎙️（ElevenLabs）\n1. 打开「语音克隆」\n2. 平台已配 Key 可直接刷新音色；否则自备 Key 粘贴保存\n3. 可选：上传几句话人声做音色克隆\n4. 粘贴话术/翻译 → 生成高仿真 MP3\n自备 Key 只存在本机浏览器；平台 Key 不出浏览器。",
    textEn: "Voice cloning 🎙️ (ElevenLabs)\n1. Open \"Voice cloning\"\n2. If the platform key is set up you can refresh voices right away; otherwise paste and save your own key\n3. Optional: upload a few sentences of your voice to clone it\n4. Paste a script/translation → generate a high-fidelity MP3\nA bring-your-own key stays in your local browser only; the platform key never leaves the browser either.",
    cta: [{ label: "打开语音实验室", kind: "voicelab" }],
  },
  {
    keys: ["翻译", "语言", "translate", "多语言"],
    text: "100 种语言实时双向翻译，走我们自己的翻译。初级会员起解锁全部 100 语种。会员买的是字符额度，不是第三方软件额度。",
    textEn: "Real-time two-way translation across 100 languages, powered by our own translation engine. All 100 languages unlock from the Starter plan up. Plans sell character quota, not third-party software quota.",
    cta: [{ label: "查看会员套餐", kind: "plans" }],
  },
  {
    keys: ["安全", "隐私", "加密", "security"],
    text: "本地 AES-256 密钥库 + Windows DPAPI 派生 · 会话/术语/人设全部落盘加密 · 官方合作平台仅走 OAuth/QR,不代持密码。安全中心还内置文件夹保险柜、系统清理与病毒扫描。",
    textEn: "Local AES-256 keystore derived via Windows DPAPI · sessions/glossaries/personas are all encrypted at rest · official partner platforms only use OAuth/QR, we never hold your passwords. The security center also includes a folder vault, system cleanup, and virus scanning.",
  },
  {
    keys: ["充值", "付款", "支付", "topup", "pay"],
    text: "支持信用卡、支付宝、微信、USDT · 企业采购可开票。点右边按钮直接进入官方充值窗口。",
    textEn: "Credit card, Alipay, WeChat Pay, and USDT are all supported · invoices available for enterprise purchases. Click the button on the right to go straight to the official top-up window.",
    cta: [{ label: "打开充值", kind: "topup" }, { label: "联系客服", kind: "support" }],
  },
  {
    keys: ["客服", "人工", "技术", "support", "help"],
    text: "官方客服 & 技术支持在同一个抽屉里,7x24 小时中英日韩响应。",
    textEn: "Official support & tech help share the same drawer, responding 24/7 in Chinese, English, Japanese and Korean.",
    cta: [{ label: "呼叫客服", kind: "support" }],
  },
];

const DEFAULT_REPLY: { text: string; textEn: string; cta: Msg["cta"] } = {
  text: "我可以帮你 👇\n1. 当前页怎么用\n2. 翻译与字符额度\n3. 会员套餐 / 安全说明\n先说你卡在哪一步。",
  textEn: "I can help with 👇\n1. How to use the current page\n2. Translation and character quota\n3. Plans / security notes\nTell me where you're stuck.",
  cta: [{ label: "联系客服", kind: "support" }, { label: "查看会员套餐", kind: "plans" }],
};

function guideForPath(pathname: string): PageGuide {
  const path = (pathname || "/").replace(/\/$/, "") || "/";
  return PAGE_GUIDES.find((g) => g.test(path)) ?? PAGE_GUIDES.find((g) => g.id === "home")!;
}

function matchReply(text: string, guide: PageGuide) {
  const t = text.toLowerCase();
  for (const r of guide.replies) if (r.keys.some((k) => t.includes(k.toLowerCase()))) return r;
  for (const r of GLOBAL_REPLIES) if (r.keys.some((k) => t.includes(k.toLowerCase()))) return r;
  return null;
}

const STORAGE_KEY = "mgpt.mia.open.v1";
const DOCK_KEY = "mgpt.mia.dock.v1";
const SIZE_KEY = "mgpt.mia.size.v1";
const MIA_SIZES = [32, 40, 48] as const;

function MiaIdle({
  className,
  size = 48,
}: {
  className?: string;
  size?: number;
}) {
  return (
    <span
      aria-hidden
      className={cn("mia-idle block", className)}
      style={{
        width: size,
        height: size,
        ["--mia-size" as string]: `${size}px`,
      }}
    />
  );
}

export function SalesBot() {
  const support = useSupport();
  const { t, locale } = useI18n();
  const zhUi = locale.toLowerCase().startsWith("zh");
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const guide = useMemo(() => guideForPath(pathname), [pathname]);
  const pageLabel = zhUi ? guide.label : (guide.labelEn ?? guide.label);
  const pageOpener = zhUi ? guide.opener : (guide.openerEn ?? guide.opener);
  const pathKeyRef = useRef(pathname);
  const guideIdRef = useRef(guide.id);
  const skipNextPathTip = useRef(false);
  const {
    isReserved,
    dialogOpen,
    setDialogOpen,
    openReservation,
    handleSuccess,
  } = useBetaReservation();

  const [open, setOpen] = useState(() => {
    try {
      return typeof sessionStorage !== "undefined" && sessionStorage.getItem(STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [teaser, setTeaser] = useState(false);
  const [docked, setDocked] = useState(() => {
    try {
      return localStorage.getItem(DOCK_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [miaSize, setMiaSize] = useState<number>(() => {
    try {
      const n = Number(localStorage.getItem(SIZE_KEY));
      return MIA_SIZES.includes(n as (typeof MIA_SIZES)[number]) ? n : 40;
    } catch {
      return 40;
    }
  });
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof localStorage !== "undefined" && !localStorage.getItem("mgpt.mia.seen") && !docked && !open) {
      const t = setTimeout(() => setTeaser(true), 2500);
      return () => clearTimeout(t);
    }
  }, [docked, open]);

  useEffect(() => {
    try {
      localStorage.setItem(DOCK_KEY, docked ? "1" : "0");
    } catch {}
  }, [docked]);

  useEffect(() => {
    try {
      localStorage.setItem(SIZE_KEY, String(miaSize));
    } catch {}
  }, [miaSize]);

  const cycleSize = () => {
    setMiaSize((s) => {
      const i = MIA_SIZES.indexOf(s as (typeof MIA_SIZES)[number]);
      return MIA_SIZES[(i + 1) % MIA_SIZES.length];
    });
  };

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, open ? "1" : "0");
    } catch {}
    if (!open) return;
    setTeaser(false);
    try {
      localStorage.setItem("mgpt.mia.seen", "1");
    } catch {}
    // 每次打开都介绍当前页；本轮换页 tip 跳过，避免和开场叠一句
    const g = guideForPath(pathname);
    const gOpener = zhUi ? g.opener : (g.openerEn ?? g.opener);
    const gLabel = zhUi ? g.label : (g.labelEn ?? g.label);
    skipNextPathTip.current = true;
    pathKeyRef.current = pathname;
    guideIdRef.current = g.id;
    const cta =
      g.cta ??
      ([
        { label: "联系客服", kind: "support" as const },
        { label: "查看会员套餐", kind: "plans" as const },
      ] satisfies Msg["cta"]);
    setMsgs((prev) => {
      if (prev.length === 0) {
        return [{ id: "op", role: "bot", content: gOpener, cta }];
      }
      const last = prev[prev.length - 1];
      if (last?.role === "bot" && (last.content === gOpener || last.content === g.opener)) return prev;
      return [
        ...prev,
        {
          id: randomId(),
          role: "bot",
          content: zhUi ? `你在「${gLabel}」。\n${gOpener}` : `You're on "${gLabel}".\n${gOpener}`,
          cta,
        },
      ];
    });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) {
      pathKeyRef.current = pathname;
      guideIdRef.current = guide.id;
      return;
    }
    if (skipNextPathTip.current) {
      skipNextPathTip.current = false;
      pathKeyRef.current = pathname;
      guideIdRef.current = guide.id;
      return;
    }
    // 同指南不刷；避免严格模式/细碎 path 抖动连闪
    if (guideIdRef.current === guide.id) {
      pathKeyRef.current = pathname;
      return;
    }
    pathKeyRef.current = pathname;
    guideIdRef.current = guide.id;
    const g = guide;
    const gOpener = zhUi ? g.opener : (g.openerEn ?? g.opener);
    const gLabel = zhUi ? g.label : (g.labelEn ?? g.label);
    setMsgs((prev) => {
      const tip = {
        id: randomId(),
        role: "bot" as const,
        content: zhUi ? `换到「${gLabel}」了。\n${gOpener}` : `Switched to "${gLabel}".\n${gOpener}`,
        cta: g.cta,
      };
      if (prev.length === 0) return [tip];
      const last = prev[prev.length - 1];
      if (last?.role === "bot" && last.content.includes(gLabel)) return prev;
      return [...prev, tip];
    });
  }, [pathname, open, guide, zhUi]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs, typing]);

  const push = (m: Msg) => setMsgs((prev) => [...prev, m]);

  const send = (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text) return;
    push({ id: randomId(), role: "user", content: text });
    setInput("");
    setTyping(true);
    const g = guideForPath(pathname);
    setTimeout(() => {
      const matched = matchReply(text, g);
      const gLabel = zhUi ? g.label : (g.labelEn ?? g.label);
      const content = matched
        ? replyText(matched, zhUi)
        : zhUi
          ? `${DEFAULT_REPLY.text}\n\n（当前页：${gLabel}）`
          : `${DEFAULT_REPLY.textEn}\n\n(Current page: ${gLabel})`;
      const cta = matched ? matched.cta : (g.cta ?? DEFAULT_REPLY.cta);
      push({ id: randomId(), role: "bot", content, cta });
      setTyping(false);
    }, 550 + Math.random() * 350);
  };

  const runCta = (kind: "plans" | "support" | "topup" | "ailab" | "voicelab" | "medialab" | "reserve") => {
    if (kind === "support") support.open("support");
    else if (kind === "topup") support.open("topup");
    else if (kind === "reserve") openReservation();
  };

  const onReserveClick = () => {
    openReservation();
  };

  const onReserveSuccess = () => {
    handleSuccess();
    push({
      id: randomId(),
      role: "bot",
      content: zhUi
        ? "已登记预约。公测上线会发邮件通知，并附 10,000 字符礼包码（与首页/套餐页同一口径）。不是即时开通 Pro，也没有一键领体验券。"
        : "Reservation registered. You'll get an email when the beta launches, along with a 10,000-character gift code (same terms as the homepage/plans page). This doesn't unlock Pro instantly, and there's no one-click trial voucher.",
      cta: [
        { label: "查看会员套餐", kind: "plans" },
        { label: "联系客服", kind: "support" },
      ],
    });
  };

  return (
    <>
      <EarlyReservationDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onSuccess={onReserveSuccess}
      />
      {docked && !open ? (
        <button
          type="button"
          onClick={() => {
            setDocked(false);
            setTeaser(false);
          }}
          className="fixed right-0 top-[58%] z-40 flex h-11 w-7 translate-x-1 items-center justify-center rounded-l-md border border-r-0 border-border bg-background/95 text-primary shadow-md backdrop-blur transition hover:translate-x-0"
          aria-label={t("ajiao.expand")}
          title={t("ajiao.expand")}
        >
          <MiaIdle size={22} className="drop-shadow-sm" />
        </button>
      ) : (
        <div className="fixed bottom-32 right-3 z-40 flex flex-col items-end gap-1.5 lg:bottom-28 lg:right-6">
          {teaser && !open && (
            <button
              onClick={() => setOpen(true)}
              className="max-w-[220px] rounded-2xl border-2 border-primary/60 bg-background p-2.5 text-left text-[12px] text-foreground shadow-2xl ring-1 ring-black/10 hover:border-primary"
            >
              <div className="flex items-center gap-1.5 text-primary">
                <span className="font-bold">{t("ajiao.name")}</span>
              </div>
              <div className="mt-0.5 text-muted-foreground">{t("ajiao.teaser")}</div>
            </button>
          )}
          {!open && (
            <div className="flex items-center gap-1 rounded-full border border-border/70 bg-background/90 px-1 py-0.5 text-[10px] shadow-sm backdrop-blur">
              <button
                type="button"
                onClick={cycleSize}
                className="rounded-full px-1.5 py-0.5 font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
                title={t("ajiao.resize")}
              >
                {miaSize}px
              </button>
              <button
                type="button"
                onClick={() => setDocked(true)}
                className="rounded-full px-1.5 py-0.5 font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
                title={t("ajiao.dock")}
              >
                {t("ajiao.dock_short")}
              </button>
            </div>
          )}
          <button
            onClick={() => setOpen((v) => !v)}
            className={cn(
              "relative grid place-items-center rounded-full transition-transform",
              open ? "h-10 w-10 bg-muted text-foreground shadow-soft" : "bg-transparent hover:scale-105",
            )}
            style={!open ? { width: miaSize, height: miaSize } : undefined}
            aria-label={open ? t("ajiao.close") : t("ajiao.open")}
          >
            {open ? (
              <X className="h-4 w-4" />
            ) : (
              <MiaIdle size={miaSize} className="drop-shadow-[0_8px_14px_rgba(234,88,12,0.32)]" />
            )}
          </button>
        </div>
      )}

      {open && (
        <div className="fixed bottom-44 right-4 z-40 flex h-[min(560px,calc(100vh-13rem))] w-[360px] max-w-[calc(100vw-2.5rem)] flex-col overflow-hidden rounded-2xl border-2 border-border bg-background text-foreground shadow-2xl ring-1 ring-black/20 lg:bottom-32 lg:right-6">
          <header className="flex items-center gap-2 border-b border-border bg-gradient-to-r from-primary/15 to-accent/10 px-4 py-3">
            <img src="/mia/idle-static.png" alt="" className="h-9 w-9 rounded-full object-contain" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[13.5px] font-bold">
                {t("ajiao.name", "阿娇")}{" "}
                <span className="rounded-full bg-success/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-success">
                  {t("ajiao.on_duty", "在岗")}
                </span>
              </div>
              <div className="truncate text-[11px] text-muted-foreground">
                {t("ajiao.page_prefix", "当前页 · ")}
                {pageLabel}
              </div>
            </div>
            <button onClick={() => setOpen(false)} className="rounded-md p-1 text-muted-foreground hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          </header>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-3 py-3">
            {!isReserved && (
              <div className="rounded-xl border border-primary/30 bg-primary/10 p-3">
                <div className="flex items-center gap-1.5 text-[12px] font-bold text-primary">
                  <Sparkles className="h-3.5 w-3.5" />
                  {t("plans.reserve_dialog_title", "内测预约 · 公测首发福利")}
                </div>
                <div className="mt-1 text-[11.5px] text-muted-foreground">
                  {t("plans.reserve_btn_sub", "上线通知我 (赠 10,000 字符)")}
                  · {t("plans.reserve_card_hint", "先预约锁定资格，细则见说明")}
                </div>
                <button
                  type="button"
                  onClick={onReserveClick}
                  className="mt-2 w-full rounded-lg bg-primary py-1.5 text-[12px] font-bold text-primary-foreground hover:brightness-110"
                >
                  {t("plans.reserve_btn", "预约公测首发优惠")}
                </button>
              </div>
            )}
            {isReserved && (
              <div className="flex items-center gap-1.5 rounded-xl border border-success/40 bg-success/10 px-3 py-2 text-[11.5px] text-success">
                <Check className="h-3.5 w-3.5" />
                {t("plans.reserve_reserved_badge", "已成功预约")}
                · {t("ajiao.reserved_mail", "上线邮件通知 + 10,000 字符礼包")}
              </div>
            )}

            {msgs.map((m) => (
              <div key={m.id} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                <div
                  className={cn(
                    "max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-[13px] leading-relaxed",
                    m.role === "user" ? "bg-primary text-primary-foreground" : "border border-border bg-surface",
                  )}
                >
                  {m.role === "bot" &&
                  (m.id === "op" ||
                    m.content === guide.opener ||
                    m.content === `你在「${guide.label}」。\n${guide.opener}`)
                    ? pageOpener
                    : m.content}
                  {m.cta && m.cta.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {m.cta.map((c, i) =>
                        c.kind === "plans" ? (
                          <Link
                            key={i}
                            to="/plans"
                            onClick={() => runCta(c.kind)}
                            className="rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary/20"
                          >
                            {ctaText(c, t)}
                          </Link>
                        ) : c.kind === "ailab" ? (
                          <Link
                            key={i}
                            to="/ai-lab"
                            className="rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary/20"
                          >
                            {ctaText(c, t)}
                          </Link>
                        ) : c.kind === "voicelab" ? (
                          <Link
                            key={i}
                            to="/voice-lab"
                            className="rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary/20"
                          >
                            {ctaText(c, t)}
                          </Link>
                        ) : c.kind === "medialab" ? (
                          <Link
                            key={i}
                            to="/media-lab"
                            className="rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary/20"
                          >
                            {ctaText(c, t)}
                          </Link>
                        ) : (
                          <button
                            key={i}
                            onClick={() => runCta(c.kind)}
                            className="rounded-full border border-border bg-background px-2 py-0.5 text-[11px] font-semibold hover:border-primary/50 hover:text-primary"
                          >
                            {ctaText(c, t)}
                          </button>
                        ),
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {typing && (
              <div className="flex justify-start">
                <div className="rounded-2xl border border-border bg-surface px-3 py-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-border p-2">
            <div className="flex flex-wrap gap-1 pb-2">
              {guide.chips.map((q) => (
                <button
                  key={q}
                  onClick={() => send(q)}
                  className="rounded-full border border-border bg-surface px-2 py-0.5 text-[10.5px] hover:border-primary/50 hover:text-primary"
                >
                  {CHIP_I18N[q] ? t(CHIP_I18N[q], q) : q}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && send()}
                placeholder={
                  zhUi ? `问「${pageLabel}」…` : `Ask about “${pageLabel}”…`
                }
                className="flex-1 rounded-lg border border-border bg-surface px-3 py-1.5 text-[12.5px] focus:border-primary focus:outline-none"
              />
              <button
                onClick={() => send()}
                disabled={!input.trim()}
                className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
