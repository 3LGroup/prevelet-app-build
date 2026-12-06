"""Rebuild PEM keys that lost their line breaks (or their BEGIN / END lines) when pasted into a CI secret.

Codemagic secrets pasted from a text file sometimes arrive as one line, as the base64 of
the whole file, or as only the lines between BEGIN and END. For each variable named on
the command line this writes a clean PEM (BEGIN line, 64-character body lines, END line)
back to Codemagic's $CM_ENV, so later steps read a valid key. Prints only names and line
counts, never a key.
"""
import base64
import os
import re
import sys

# DER object identifiers that mark a PKCS#8 key ("PRIVATE KEY"): rsaEncryption, ecPublicKey.
PKCS8_OIDS = (bytes.fromhex('06092a864886f70d010101'), bytes.fromhex('06072a8648ce3d0201'))

out = os.environ.get('CM_ENV')
for name in sys.argv[1:]:
    raw = (os.environ.get(name) or '').strip()
    if not raw:
        print(f'{name}: EMPTY')
        continue
    if 'BEGIN' not in raw:
        compact = re.sub(r'\s+', '', raw)
        try:
            data = base64.b64decode(compact, validate=True)
        except Exception:
            print(f'{name}: neither PEM nor base64')
            continue
        try:  # the whole file, base64-encoded
            text = data.decode().strip()
            if 'BEGIN' not in text:
                raise ValueError
            raw = text
        except Exception:  # only the lines between BEGIN and END were pasted
            label = 'PRIVATE KEY' if any(oid in data for oid in PKCS8_OIDS) else 'RSA PRIVATE KEY'
            raw = f'-----BEGIN {label}-----\n{compact}\n-----END {label}-----'
    m = re.search(r'-----BEGIN ([A-Z ]+)-----(.*?)-----END \1-----', raw, re.S)
    if not m:
        print(f'{name}: no BEGIN/END pair')
        continue
    label, body = m.group(1), re.sub(r'\s+', '', m.group(2))
    try:
        base64.b64decode(body, validate=True)
    except Exception:
        print(f'{name}: body is not valid base64 (copied only part of it?)')
        continue
    pem = (f'-----BEGIN {label}-----\n'
           + '\n'.join(body[i:i + 64] for i in range(0, len(body), 64))
           + f'\n-----END {label}-----')
    if out:
        with open(out, 'a') as f:
            f.write(f'{name}<<PEMEOF\n{pem}\nPEMEOF\n')
    print(f'{name}: ok ({label}, {pem.count(chr(10)) + 1} lines)')
