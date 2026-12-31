"""只读本机页面，不打开窗口。"""

import sys
from pathlib import Path

页面 = ("工作台", "联系人", "翻译", "对话", "人设", "设置")
界面 = Path(__file__).resolve().parent / "界面.html"
允许地址 = "https://api.deepseek.com/chat/completions"
外网 = ("http" + "://", "https" + "://")


def main() -> int:
    文本 = 界面.read_text(encoding="utf-8")
    小写 = 文本.replace(允许地址, "").lower()
    缺少 = [名称 for 名称 in 页面 if 名称 not in 文本]
    命中 = [前缀 for 前缀 in 外网 if 前缀 in 小写]
    if 缺少 or 命中:
        print("检查未通过")
        if 缺少:
            print("缺少页面名：" + "、".join(缺少))
        if 命中:
            print("发现外网地址")
        return 1
    print("检查通过")
    print("六个页面名都在：工作台、联系人、翻译、对话、人设、设置")
    print("没有外网页面，只有 DeepSeek 接口地址")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
