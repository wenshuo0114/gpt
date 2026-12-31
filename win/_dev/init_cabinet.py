"""建一个新的空柜子（Windows 版）。口令、屏幕、时区与窗口运行时一致。"""

import app as appmod
from cabinet.store import Cabinet

宽, 高, 时区 = appmod.当前环境()
柜子 = Cabinet(appmod.柜子文件, machine_id=appmod.本机机器码())
print("机器码文件:", appmod._机器码文件())
print("屏幕:", 宽, 高, "时区:", 时区)
if appmod.柜子文件.exists():
    print("柜子已存在，不覆盖:", appmod.柜子文件)
else:
    恢复码 = 柜子.initialize("700520", 宽, 高, 时区)
    print("已建新柜子:", appmod.柜子文件)
    print("恢复码（只出现这一次）:", 恢复码)
