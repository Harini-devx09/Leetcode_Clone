import urllib.request, json

tests = [
    ("print(2+3)", 71, "print(2+3)=5", "5", None),
    ("print(input())", 71, "stdin hello world", "hello world", "hello world"),
    ("print(1", 71, "syntax error", None, None),
]

for src, lang, desc, exp, stdin in tests:
    body = {"source_code": src, "language_id": lang}
    if stdin:
        body["stdin"] = stdin
    data = json.dumps(body).encode()
    req = urllib.request.Request(
        "http://judge0-server:2358/submissions?wait=true",
        data=data,
        headers={"Content-Type": "application/json", "X-Auth-Token": "my_secret_auth_token_2026"},
        method="POST",
    )
    resp = json.loads(urllib.request.urlopen(req).read().decode())
    status = resp.get("status", {}).get("id")
    stdout = (resp.get("stdout") or "").strip()
    stderr = (resp.get("stderr") or "").strip()
    compile_output = (resp.get("compile_output") or "").strip()

    if exp:
        assert stdout == exp or exp in stdout or exp in compile_output, \
            f"FAIL {desc}: expected {exp!r}, got stdout={stdout!r} stderr={stderr!r} compile={compile_output!r}"
    print(f"PASS: {desc} (status={status}, time={resp.get('time','?')}s)")

print("ALL TESTS PASSED")
