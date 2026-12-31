"""数据柜命令行。口令只从环境变量 CABINET_PASSPHRASE 或标准输入读取。"""

from __future__ import annotations

import argparse
import getpass
import json
import os
import sys

from .store import Cabinet, CabinetError, UnlockError


def read_passphrase() -> str:
    value = os.environ.get("CABINET_PASSPHRASE")
    if value:
        return value
    if sys.stdin.isatty():
        value = getpass.getpass("口令（不会回显）: ")
    else:
        value = sys.stdin.readline()
        if value.endswith("\n"):
            value = value[:-1]
    if value == "":
        raise CabinetError("未提供口令")
    return value


def read_recovery(argument: str | None) -> str | None:
    if argument:
        return argument
    value = os.environ.get("CABINET_RECOVERY_CODE")
    if value:
        return value
    return None


def emit(data: dict) -> int:
    json.dump(data, sys.stdout, ensure_ascii=False, separators=(",", ":"))
    sys.stdout.write("\n")
    if data.get("status") == "需要二次验证":
        return 2
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python3 -m cabinet",
        description="本机数据柜。柜子拷到 machine-id 不同的机器上打不开。",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    init = sub.add_parser("init", help="初始化加密柜子，并只这一次显示恢复码")
    _add_file(init)
    _add_screen(init)

    put = sub.add_parser("put-contact", help="放入一条联系人")
    _add_file(put)
    _add_screen(put)
    put.add_argument("--name", required=True)
    put.add_argument("--note", default="")
    put.add_argument("--recovery-code", default=None)

    close = sub.add_parser("close", help="关上柜子，不读出记录")
    _add_file(close)

    open_ = sub.add_parser("open", help="打开柜子并读出；屏幕变化时先二次验证")
    _add_file(open_)
    _add_screen(open_)
    open_.add_argument("--recovery-code", default=None)
    return parser


def _add_file(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--file", required=True, help="柜子文件路径")


def _add_screen(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--width", type=int, required=True)
    parser.add_argument("--height", type=int, required=True)
    parser.add_argument("--timezone", required=True)


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        passphrase = read_passphrase()
        cabinet = Cabinet(args.file)
        if args.command == "init":
            recovery_code = cabinet.initialize(passphrase, args.width, args.height, args.timezone)
            print("恢复码只在本次初始化的输出里出现一次，请另行记下。", file=sys.stderr)
            return emit({"status": "已初始化", "recovery_code": recovery_code})
        if args.command == "put-contact":
            result = cabinet.add_contact(
                passphrase,
                args.width,
                args.height,
                args.timezone,
                args.name,
                args.note,
                read_recovery(args.recovery_code),
            )
            return emit(result)
        if args.command == "close":
            return emit(cabinet.close(passphrase))
        if args.command == "open":
            return emit(
                cabinet.open(
                    passphrase,
                    args.width,
                    args.height,
                    args.timezone,
                    read_recovery(args.recovery_code),
                )
            )
    except UnlockError:
        print("无法打开柜子", file=sys.stderr)
        return 1
    except CabinetError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    parser.error("未知命令")
    return 1
