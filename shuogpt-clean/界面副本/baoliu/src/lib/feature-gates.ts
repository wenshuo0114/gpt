/**
 * Product feature gates — flip only when hub / SHUO authorizes.
 *
 * 客户自备代理 / 时区 / 经纬 / 指纹：填写台已拆，只留锁定壳。
 * 正式律师服务条款公示前不开放；不卖线路、不做指纹中继。
 * 开闸：把 CUSTOMER_ENV_CONFIG_UNLOCKED 改为 true（须 SHUO 授权）。
 */
export const CUSTOMER_ENV_CONFIG_UNLOCKED = false;

export const CUSTOMER_ENV_CONFIG_LOCK_DETAIL =
  "客户自备代理/时区/经纬/指纹已锁定：填写台已拆除。正式律师条款公示前不开放；我们不卖住宅线路、不做指纹中继。";

/**
 * 云端翻译历史（Supabase translations 表）：默认关闭；云仓 UI 已拆。
 * 历史本机保管；不当 SHUOGPT 聊天/翻译云仓。
 * Supabase 若仍用于其它业务库——与「云端历史开闸」分开。
 * 开闸：改为 true，且 .env 配齐 VITE_SUPABASE_*（须 SHUO 授权）。
 */
export const CLOUD_TRANSLATION_HISTORY_UNLOCKED = false;

export const CLOUD_TRANSLATION_HISTORY_LOCK_DETAIL =
  "云端翻译历史已锁定：不当聊天/译文云仓；云端登录与云列表 UI 已拆除。历史默认本机保管。";

/**
 * AI Lab 表面：只挂 SHUO 本人已有原厂 KEY、可测的厂商。
 * 未授权 / 尚未有 Key 的正规厂商先锁、不写进前台预设与目录。
 * 开闸：往数组里追加 preset id / vendor 名（须已有本人原厂密钥）。
 */
export const BYOK_UNLOCKED_PRESET_IDS = ["deepseek"] as const;
export const AI_LAB_UNLOCKED_VENDORS = ["DeepSeek"] as const;

/**
 * 换脸、语音克隆：默认关闭。
 * 没有杨硕同意，不得把这两项改为 true。
 */
export const FACE_SWAP_UNLOCKED = false;
export const VOICE_CLONE_UNLOCKED = false;

export const FACE_SWAP_LOCK_DETAIL =
  "换脸已关闭。没有杨硕同意，不得打开。";

export const VOICE_CLONE_LOCK_DETAIL =
  "语音克隆已关闭。没有杨硕同意，不得打开。";

/**
 * 联盟入口（旧称合作商品 / 库存中台）：内测与正式联盟接通前锁定。
 * 不当二手贩子；前台目录默认空；仅自有会员/字符等产品能力可售。
 * 库存运营台已拆；开闸后只挂 partner_checkout + 厂商官方 external_url（须 SHUO 授权）。
 * 开闸：改为 true。
 */
export const PARTNER_CATALOG_UNLOCKED = false;

export const PARTNER_CATALOG_LOCK_DETAIL =
  "联盟入口已锁定：不新增、不上架第三方或合租类商品。正式接通正规厂商官方联盟后再开闸；只跳官方入口，不当中间商囤货。";

/**
 * 收付款 / 充值下单（Stripe、USDT 订单、合作订单）：内测不对外收款。
 * 后台内存「收付款控制台」假店已拆；只留锁定壳。开闸后接真 API，不恢复假账本。
 * 开闸：改为 true，且 Stripe / 条款 / 律师文书就绪（须 SHUO 授权）。
 */
export const PAYMENTS_UNLOCKED = false;

export const PAYMENTS_LOCK_DETAIL =
  "收付款已锁定：内测不创建充值/会员订单，不接 Stripe 入账；后台假账本已拆除。正式条款与支付通道就绪后再开闸。";

/**
 * 现网产品面：仅联系人内测对外（验收同学 / 私密分发）。
 * 翻译、桥接、实验室、套餐等入口暂停；本机 `bun run dev` 不受影响。
 * 管理员 isAdmin 仍可走全站（SHUO 验现网）。
 * 开闸：改为 false（须 SHUO 授权，且正式条款/资质就绪）。
 */
export const CONTACT_BETA_SURFACE_ONLY = true;

export const CONTACT_BETA_LOCK_DETAIL =
  "内测阶段仅开放联系人验收；翻译、桥接、实验室、收付款等入口已暂停。正式条款与资质齐备后再开闸。";
