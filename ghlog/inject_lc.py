#!/usr/bin/env python3
"""往 arm64 Mach-O 里插入一条 LC_LOAD_DYLIB（只用 header 后的 0 填充区，不搬段）。
用法: inject_lc.py <binary> <dylib path>    例: inject_lc.py 格航控车 @executable_path/Frameworks/ghlog.dylib
"""
import struct
import sys

LC_LOAD_DYLIB = 0xC
LC_SEGMENT_64 = 0x19

p, dylib = sys.argv[1], sys.argv[2]
data = bytearray(open(p, 'rb').read())
if struct.unpack('<I', data[:4])[0] != 0xFEEDFACF:
    sys.exit('不是 64 位 thin Mach-O（fat 需要先 lipo 拆）')

ncmds = struct.unpack('<I', data[16:20])[0]
sizeofcmds = struct.unpack('<I', data[20:24])[0]
hdr_end = 32 + sizeofcmds

# 找所有 section 的最小文件偏移，就是 header 后可用空白的上界
min_off = 1 << 62
off = 32
for _ in range(ncmds):
    cmd, size = struct.unpack('<II', data[off:off + 8])
    if cmd == LC_SEGMENT_64:
        nsects = struct.unpack('<I', data[off + 64:off + 68])[0]
        for i in range(nsects):
            sec = off + 72 + i * 80
            soff = struct.unpack('<I', data[sec + 48:sec + 52])[0]
            if soff and soff < min_off:
                min_off = soff
    off += size

pad = min_off - hdr_end
need = 24 + len(dylib.encode()) + 1
need_aligned = (need + 7) & ~7
print(f'ncmds={ncmds} sizeofcmds={sizeofcmds} padding={pad} need={need_aligned}')
if pad < need_aligned:
    sys.exit('header 后空白不够，不能原地插入（需要搬段，放弃）')

# 确认这段确实是 0
region = data[hdr_end:hdr_end + need_aligned]
if any(region):
    sys.exit('header 后不是空白，放弃（避免破坏内容）')

lc = struct.pack('<IIIIII', LC_LOAD_DYLIB, need_aligned, 24, 2, 0x10000, 0x10000)
name = dylib.encode()
blob = lc + name + b'\x00'
blob = blob + b'\x00' * (need_aligned - len(blob))
data[hdr_end:hdr_end + need_aligned] = blob

struct.pack_into('<I', data, 16, ncmds + 1)
struct.pack_into('<I', data, 20, sizeofcmds + need_aligned)
open(p, 'wb').write(data)
print('已注入：', dylib)
