"""把连写的代码按词切开。不联网，不读图片。"""

from __future__ import annotations

import re

_标识 = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")


def 拆开连写(text: str) -> str:
    if not isinstance(text, str) or text == "":
        return ""

    def 替换(match: re.Match[str]) -> str:
        token = match.group(0)
        if not _需要拆(token):
            return token
        return _拆标识(token)

    return _标识.sub(替换, text)


def _需要拆(token: str) -> bool:
    if "_" in token and any(char.isalpha() for char in token):
        return True
    has_lower = any(char.islower() for char in token)
    has_upper = any(char.isupper() for char in token)
    has_digit = any(char.isdigit() for char in token)
    if has_lower and has_upper and len(token) >= 3:
        return True
    if has_digit and any(char.isalpha() for char in token) and len(token) >= 3:
        return True
    return False


def _拆标识(token: str) -> str:
    words: list[str] = []
    for piece in token.split("_"):
        if piece:
            words.extend(_拆驼峰(piece))
    return " ".join(words)


def _拆驼峰(piece: str) -> list[str]:
    current: list[str] = []
    words: list[str] = []
    for index, char in enumerate(piece):
        if index and _该断开(piece, index):
            words.append("".join(current))
            current = [char]
        else:
            current.append(char)
    if current:
        words.append("".join(current))
    return words


def _该断开(piece: str, index: int) -> bool:
    previous = piece[index - 1]
    char = piece[index]
    if char.isupper() and previous.islower():
        return True
    if char.isupper() and previous.isupper() and index + 1 < len(piece) and piece[index + 1].islower():
        return True
    if char.isdigit() and previous.isalpha():
        return True
    if char.isalpha() and previous.isdigit():
        return True
    return False
