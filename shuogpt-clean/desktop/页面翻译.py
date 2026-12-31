"""只读右边已经打开的聊天里、对方现在看得见的字。不读登录状态，不保存聊天。"""

from __future__ import annotations

收集脚本 = r"""
(function () {
  var 根 = document.querySelector("#main");
  if (!根) return JSON.stringify({句子: [], 主栏: false, 块数: 0});
  var 列表 = 根.querySelectorAll("[data-pre-plain-text]");
  var 结果 = [];
  var 位置 = [];
  var 起点 = Number(根.getAttribute("data-shuge-n") || "0");
  for (var i = 0; i < 列表.length; i++) {
    var 旧 = 列表[i];
    var 已有 = 旧 && 旧.getAttribute("data-shuge");
    if (!已有) continue;
    var 旧点 = 旧.querySelector(".selectable-text, span[dir]") || 旧;
    var 旧盒 = 旧点.getBoundingClientRect();
    位置.push({
      序号: 已有,
      左: Math.round(旧盒.left),
      上: Math.round(旧盒.top),
      宽: Math.round(旧盒.width),
      高: Math.round(旧盒.height),
      可见: 旧盒.bottom > 0 && 旧盒.top < window.innerHeight
    });
  }
  for (var j = 列表.length - 1; j >= 0 && 结果.length < 8; j--) {
    var 块 = 列表[j];
    if (!块 || 块.getAttribute("data-shuge") || 块.getAttribute("data-shuge-wait")) continue;
    if (块.closest("[data-shuge], [data-shuge-wait]")) continue;
    var 点 = 块.querySelector(".selectable-text, span[dir]") || 块;
    var 文源 = 点;
    if (点 === 块) {
      文源 = 点.cloneNode(true);
      var 去掉 = 文源.querySelectorAll("[data-shuge-line]");
      for (var k = 0; k < 去掉.length; k++) 去掉[k].remove();
    }
    var 盒 = 点.getBoundingClientRect();
    if (盒.bottom < 0 || 盒.top > window.innerHeight || 盒.width < 2) continue;
    var 文 = (文源.innerText || "").trim();
    if (!文 || 文.length > 4000) continue;
    var 行 = 块.closest("[data-id]");
    var 编号 = 行 ? (行.getAttribute("data-id") || "") : "";
    if (编号.length > 180) 编号 = "";
    var 谁 = 编号.indexOf("true_") === 0 ? "我" : "对方";
    起点 += 1;
    var 号 = String(起点);
    块.setAttribute("data-shuge-wait", 号);
    结果.unshift({
      序号: 号,
      文字: 文,
      谁: 谁,
      编号: 编号,
      左: Math.round(盒.left),
      上: Math.round(盒.top),
      宽: Math.round(盒.width),
      高: Math.round(盒.height)
    });
  }
  根.setAttribute("data-shuge-n", String(起点));
  return JSON.stringify({句子: 结果, 位置: 位置, 主栏: true, 块数: 列表.length});
})();
"""


电报收集脚本 = r"""
(function () {
  var 根 = document.querySelector("#MiddleColumn") || document.querySelector(".messages-layout");
  if (!根) return JSON.stringify({句子: [], 主栏: false, 块数: 0});
  var 旧层 = document.getElementById("shuge-lines");
  if (旧层) 旧层.remove();
  var 列表 = 根.querySelectorAll(".Message");
  if (!window.__shuge跟) {
    window.__shuge跟 = true;
    var 跟 = function () { requestAnimationFrame(function () {
      var 行们 = document.querySelectorAll("body > [data-shuge-line]");
      for (var n = 0; n < 行们.length; n++) {
        var 旧行 = 行们[n];
        var 消息 = document.querySelector('[data-shuge="' + (旧行.getAttribute("data-for") || "") + '"]');
        var 点 = 消息 ? 消息.querySelector(".text-content") : null;
        var 盒 = 点 ? 点.getBoundingClientRect() : null;
        var 输入 = document.querySelector("#editable-message-text") || document.querySelector(".Composer");
        var 底 = 输入 ? 输入.getBoundingClientRect().top - 6 : window.innerHeight - 8;
        var 高 = 旧行.offsetHeight || 36;
        if (!盒 || 盒.bottom < 40 || 盒.top > 底) { 旧行.style.display = "none"; continue; }
        var 上 = 盒.bottom + 2;
        if (上 + 高 > 底) 上 = 盒.top - 高 - 2;
        if (上 < 40 || 上 + 高 > 底) { 旧行.style.display = "none"; continue; }
        旧行.style.display = "block";
        旧行.style.left = Math.round(盒.left) + "px";
        旧行.style.top = Math.round(上) + "px";
        旧行.style.width = Math.max(120, Math.round(盒.width)) + "px";
      }
    }); };
    根.addEventListener("scroll", 跟, true);
    根.addEventListener("wheel", 跟, true);
  }
  var 结果 = [];
  var 位置 = [];
  var 起点 = Number(根.getAttribute("data-shuge-n") || "0");
  for (var j = 列表.length - 1; j >= 0 && 结果.length < 8; j--) {
    var 块 = 列表[j];
    if (!块 || 块.getAttribute("data-shuge") || 块.getAttribute("data-shuge-wait")) continue;
    var 点 = 块.querySelector(".text-content");
    if (!点) continue;
    var 文源 = 点.cloneNode(true);
    var 去掉 = 文源.querySelectorAll("[data-shuge-line]");
    for (var k = 0; k < 去掉.length; k++) 去掉[k].remove();
    var 盒 = 点.getBoundingClientRect();
    if (盒.bottom < 0 || 盒.top > window.innerHeight || 盒.width < 2) continue;
    var 文 = (文源.innerText || "").trim().replace(/\s*\d{1,2}:\d{2}\s*$/, "");
    if (!文 || 文.length > 4000) continue;
    var 编号 = 块.getAttribute("data-message-id") || "";
    if (编号.length > 180) 编号 = "";
    var 谁 = (块.className || "").indexOf("own") >= 0 ? "我" : "对方";
    起点 += 1;
    var 号 = String(起点);
    块.setAttribute("data-shuge-wait", 号);
    结果.unshift({
      序号: 号,
      文字: 文,
      谁: 谁,
      编号: 编号,
      左: Math.round(盒.left),
      上: Math.round(盒.top),
      宽: Math.round(盒.width),
      高: Math.round(盒.height)
    });
  }
  根.setAttribute("data-shuge-n", String(起点));
  return JSON.stringify({句子: 结果, 位置: 位置, 主栏: true, 块数: 列表.length});
})();
"""


def 显示脚本(正文: str) -> str:
    return (
        "(function () {"
        f"var 各项 = {正文};"
        "if (!各项 || !各项.length) return;"
        "for (var i = 0; i < 各项.length; i++) {"
        "var 项 = 各项[i];"
        "if (!项 || !/^[0-9]+$/.test(String(项.序号 || ''))) continue;"
        "var 块 = document.querySelector('[data-shuge-wait=\"' + 项.序号 + '\"]');"
        "if (!块) continue;"
        "var 记住 = /^[0-9]+$/.test(String(项.沿用 || '')) ? String(项.沿用) : String(项.序号);"
        "块.setAttribute('data-shuge', 记住);"
        "块.removeAttribute('data-shuge-wait');"
        "if (!项.译文) continue;"
        "var 电报 = document.querySelector('#MiddleColumn');"
        "var 行 = document.querySelector('[data-shuge-line][data-for=\"' + 记住 + '\"]');"
        "if (!行) {"
        "行 = document.createElement('div');"
        "行.setAttribute('data-shuge-line', '1');"
        "行.setAttribute('data-for', 记住);"
        "}"
        "行.textContent = String(项.译文);"
        "if (电报) {"
        "var 旧层 = document.getElementById('shuge-lines');"
        "if (旧层) 旧层.remove();"
        "行.style.cssText = 'position:fixed;z-index:20;pointer-events:none;padding:4px 6px;white-space:pre-wrap;color:#1a1a1a;background:rgba(255,255,255,.94);border-radius:6px;line-height:1.4;';"
        "document.body.appendChild(行);"
        "var 点 = 块.querySelector('.text-content');"
        "var 盒 = 点 ? 点.getBoundingClientRect() : 块.getBoundingClientRect();"
        "var 输入 = document.querySelector('#editable-message-text') || document.querySelector('.Composer');"
        "var 底 = 输入 ? 输入.getBoundingClientRect().top - 6 : window.innerHeight - 8;"
        "var 高 = 36;"
        "var 上 = 盒.bottom + 2;"
        "if (上 + 高 > 底) 上 = 盒.top - 高 - 2;"
        "行.style.left = Math.round(盒.left) + 'px';"
        "行.style.top = Math.round(上) + 'px';"
        "行.style.width = Math.max(120, Math.round(盒.width)) + 'px';"
        "if (上 < 40 || 上 + 高 > 底) 行.style.display = 'none';"
        "} else {"
        "行.style.cssText = 'display:block;margin-top:6px;padding:4px 6px;white-space:pre-wrap;color:#1a1a1a;background:rgba(255,255,255,.94);border-radius:6px;line-height:1.4;';"
        "var 放 = 块.querySelector('.selectable-text') || 块;"
        "放.appendChild(行);"
        "}"
        "}"
        "})();"
    )


对上脚本 = r"""
(function () {
  var 电报 = document.querySelector("#MiddleColumn");
  if (电报) {
    var 名 = 电报.querySelector(".ChatInfo h3, h3.fullName, .ChatInfo .title");
    var 标题 = 名 ? (名.innerText || "").trim().split("\n")[0] : "";
    if (!标题) return JSON.stringify({开了: false});
    var 列表 = 电报.querySelectorAll(".Message");
    var 句子 = [];
    var 哈希 = (location.hash || "").replace(/^#/, "");
    var 对话号 = ("tg:" + (哈希 || 标题)).slice(0, 80);
    for (var i = 0; i < 列表.length && 句子.length < 40; i++) {
      var 块 = 列表[i];
      var 点 = 块.querySelector(".text-content");
      if (!点) continue;
      var 文 = (点.innerText || "").trim().replace(/\s*\d{1,2}:\d{2}\s*$/, "");
      if (!文 || 文.length > 4000) continue;
      var 编号 = 块.getAttribute("data-message-id") || 文.slice(0, 40);
      if (编号.length > 180) 编号 = 编号.slice(0, 180);
      var 谁 = (块.className || "").indexOf("own") >= 0 ? "我" : "对方";
      句子.push({谁: 谁, 文字: 文, 编号: "tg:" + 编号});
    }
    return JSON.stringify({开了: true, 标题: 标题.slice(0, 40), 对话号: 对话号, 句子: 句子});
  }
  var 根 = document.querySelector("#main");
  if (!根) return JSON.stringify({开了: false});
  var 名节 = 根.querySelector("header span[title]");
  var 标题 = 名节 ? (名节.getAttribute("title") || "").trim() : "";
  if (!标题) return JSON.stringify({开了: false});
  var 列表 = 根.querySelectorAll("[data-pre-plain-text]");
  var 句子 = [];
  var 对话号 = "";
  for (var i = 0; i < 列表.length; i++) {
    var 块 = 列表[i];
    if (!块) continue;
    var 点 = 块.querySelector(".selectable-text, span[dir]") || 块;
    var 文源 = 点;
    if (点 === 块) {
      文源 = 点.cloneNode(true);
      var 去掉 = 文源.querySelectorAll("[data-shuge-line]");
      for (var k = 0; k < 去掉.length; k++) 去掉[k].remove();
    }
    var 文 = (文源.innerText || "").trim();
    if (!文 || 文.length > 4000) continue;
    var 行 = 块.closest("[data-id]");
    var 编号 = 行 ? (行.getAttribute("data-id") || "") : "";
    if (编号.length > 180) 编号 = "";
    var 段 = 编号.split("_");
    if (!对话号 && 段.length > 2) 对话号 = 段[1];
    var 谁 = 编号.indexOf("true_") === 0 ? "我" : "对方";
    if (句子.length < 40) 句子.push({谁: 谁, 文字: 文, 编号: 编号 || 文.slice(0, 40)});
  }
  return JSON.stringify({开了: true, 标题: 标题, 对话号: 对话号, 句子: 句子});
})();
"""


def 草稿脚本(正文: str) -> str:
    return (
        "(function () {"
        f"var 字 = {正文};"
        "if (typeof 字 !== 'string' || !字.trim()) return '空';"
        "var 框 = document.querySelector('#editable-message-text');"
        "if (!框) 框 = document.querySelector('#main div[contenteditable=\"true\"][data-tab=\"10\"]');"
        "if (!框) 框 = document.querySelector('#main footer div[contenteditable=\"true\"]');"
        "if (!框) 框 = document.querySelector('footer div[contenteditable=\"true\"][role=\"textbox\"]');"
        "if (!框) return '无框';"
        "框.focus();"
        "var 选 = window.getSelection();"
        "var 范围 = document.createRange();"
        "范围.selectNodeContents(框);"
        "if (选) { 选.removeAllRanges(); 选.addRange(范围); }"
        "var 写上 = false;"
        "try { 写上 = document.execCommand('insertText', false, 字); } catch (e) { 写上 = false; }"
        "var 现 = (框.innerText || '').replace(/\\s+/g, ' ');"
        "var 头 = 字.slice(0, 12);"
        "if (现.indexOf(头) === -1) {"
        "框.dispatchEvent(new InputEvent('beforeinput', {bubbles:true, cancelable:true, inputType:'insertText', data:字}));"
        "现 = (框.innerText || '').replace(/\\s+/g, ' ');"
        "}"
        "if (现.indexOf(头) === -1) return '没写上';"
        "return '已写';"
        "})();"
    )


def 忘掉脚本(正文: str) -> str:
    return (
        "(function () {"
        f"var 号列表 = {正文};"
        "if (!号列表) return;"
        "for (var i = 0; i < 号列表.length; i++) {"
        "if (!/^[0-9]+$/.test(String(号列表[i]))) continue;"
        "var 块 = document.querySelector('[data-shuge=\"' + 号列表[i] + '\"]');"
        "if (!块) continue;"
        "var 行 = 块.querySelector('[data-shuge-line]');"
        "if (行) 行.remove();"
        "块.removeAttribute('data-shuge');"
        "}"
        "})();"
    )


def 放弃脚本(正文: str) -> str:
    return (
        "(function () {"
        f"var 号列表 = {正文};"
        "if (!号列表) return;"
        "for (var i = 0; i < 号列表.length; i++) {"
        "if (!/^[0-9]+$/.test(String(号列表[i]))) continue;"
        "var 块 = document.querySelector('[data-shuge-wait=\"' + 号列表[i] + '\"]');"
        "if (!块) continue;"
        "块.removeAttribute('data-shuge-wait');"
        "}"
        "})();"
    )


def 脚本不含登录信息() -> bool:
    小写 = (收集脚本 + 电报收集脚本 + 对上脚本).lower()
    for 词 in ("cookie", "localstorage", "sessionstorage", "indexeddb", "password"):
        if 词 in 小写:
            return False
    return (
        "data-pre-plain-text" in 收集脚本
        and "selectable-text" in 收集脚本
        and "text-content" in 电报收集脚本
        and "image" not in 小写
    )
