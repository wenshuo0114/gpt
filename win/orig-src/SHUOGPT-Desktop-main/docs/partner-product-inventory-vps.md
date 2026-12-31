# 联盟入口 · 商品口径（重写 · 2026-09-08）

> **只动本仓口径，不动 VPS Partner。**  
> 旧「合作商品 / 库存中台 / 合租代售」方案已否决；本文件是现行口径。

## 现在（唯一）

- **不当二手贩子**：不挂合租、独享池、代售第三方 API 钥匙。
- **前台目录默认空**：`PARTNER_CATALOG_UNLOCKED=false` 时 `GET /api/shuogpt/catalog/products` → `{ items: [] }`。
- **自有可卖**：会员字符 / 人设等本产品能力（走 `/plans` 等，不靠合作库存表）。
- **以后若开闸**：只挂 **正规厂商官方联盟** → `partner_checkout` + 官方 `external_url`（跳转官方入口），不当中间商囤货。
- **接不上联盟** → 不硬挂假商品；客户用 BYOK 或自去厂商申请。

## 本仓已拆掉什么

| 项 | 状态 |
|----|------|
| Worker 内存 `partner-products-store` | **已删除**（非现网读路径） |
| 临时静态 Token `admin-api-guard` | **已删除**（未接线） |
| 后台「加货 / 扣减 / 上架草稿」库存壳 | **已拆**；页签改为锁定说明壳 |
| 前台合作商品卡片 | 早已不挂；API 关闸返空 |

## 仍保留（给以后正规联盟）

| 层 | 作用 |
|----|------|
| `feature-gates.ts` · `PARTNER_CATALOG_UNLOCKED` | 开闸开关（默认关） |
| `catalog/products` 空目录 | 关闸时不暴露任何第三方货 |
| `partner-catalog-bridge` + `shuogpt-api-proxy` | Web↔VPS 路径映射；**写操作关闸返 423** |
| VPS 上历史表名（若有） | **未授权不改、不删、不重置**；有钥后再只读核对 |

## 开闸条件（须 SHUO 点名）

1. 正规厂商**官方联盟 / 合作计划**已接通。  
2. 只配置 `partner_checkout` + 官方 `external_url`。  
3. 律师/服务条款与支付口径就绪（若涉及收款另开 `PAYMENTS_UNLOCKED`）。  
4. **不**恢复合租库存运营台；**不**把 VPS 库存当卖灰产货的通道。

## 和 VPS 的边界

- Messiah Edge（对话）≠ VPS Partner（`api.shuogpt.com` / `shuogpt-api`）。  
- 改本仓闸门 / 文档 / 后台壳 ≠ 动 VPS 库或硬限。  
- 库存表是否异常：有钥后**只读**查；不开闸乱写。
