"""Run with Python and the path to an installed Windows grader directory."""
import json
from pathlib import Path
import subprocess
import sys


def check(runtime, installed=False):
    worker = Path(__file__).resolve().parents[1] / "grader" / "worker.py"
    args = ["worker.py"] if installed else [
        "-c", "import sys,os;sys.path.insert(0,os.getcwd());__file__=os.path.abspath('worker.py');exec(compile(sys.argv[1],__file__,'exec'))",
        worker.read_text(encoding="utf8"),
    ]
    cases = [
        ("print(pow(2, 998244351, 998244353))", "499122177"),
        ("class Solution:\n    def solve(self, x): return pow(x, 5, 7)", "4"),
        ("print(pow(2, 100) + 1 == 2 ** 100 + 1)", "True"),
        ("print(math.pow(3, 2), isqrt(16))", "9.0 4"),
        ("from math import pow\nprint(pow(2, 3))", "8.0"),
    ]
    requests = []
    for code, expected in cases:
        functional = code.startswith("class ")
        item = dict(grader="lcb-functional" if functional else "lcb-stdin",
                    func_name="solve", n_tests=1,
                    _tests=[dict(input="2" if functional else "", output=expected)])
        requests.append(json.dumps(dict(item=item, answer=f"```python\n{code}\n```")))
    output = subprocess.run([runtime / "python.exe", "-I", "-u", *args], cwd=runtime,
                            input="\n".join(requests) + "\n", text=True, stdout=subprocess.PIPE,
                            check=True, timeout=75)
    results = [json.loads(line) for line in output.stdout.splitlines()]
    print([r["note"] for r in results])
    assert len(results) == len(cases) and all(r["correct"] for r in results)


if __name__ == "__main__":
    check(Path(sys.argv[1]).resolve(), "--installed" in sys.argv)
