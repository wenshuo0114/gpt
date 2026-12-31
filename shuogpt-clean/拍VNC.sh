#!/bin/bash
# 拍下当前最前面的窗口，保存到桌面。不上传。
set -u
桌面="${HOME}/Desktop"
目录="${HOME}/shuogpt-clean/截图"
mkdir -p "$目录"
名字="拍VNC-$(date +%H%M%S).png"
文件="${桌面}/${名字}"
notify-send -t 2500 "拍 VNC" "请马上用鼠标点一下 VNC 黑窗口，然后手离开。2 秒后自动拍。"
xfce4-screenshooter -w -d 2 -s "$文件"
if [[ -f "$文件" ]]; then
  cp -f "$文件" "${目录}/${名字}"
  notify-send "已拍好" "桌面上多了一张 ${名字}。把它拖进聊天即可。"
else
  notify-send "没拍到" "再双击一次桌面上的「拍VNC」。"
fi
