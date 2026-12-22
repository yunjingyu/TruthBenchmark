import hashlib, shutil, subprocess, sys, tempfile
from pathlib import Path
dest = Path(sys.argv[1])
dest.mkdir(parents=True,exist_ok=True)
with tempfile.TemporaryDirectory(dir=dest) as temp:
    uv = shutil.which("uv") or str(Path.home()/".local/bin/uv")
    subprocess.run([uv,"pip","install","--no-deps","--target",temp,"imageio-ffmpeg==0.6.0"],check=True)
    exe=Path(temp)/"imageio_ffmpeg/binaries/ffmpeg-linux-x86_64-v7.0.2"
    if hashlib.sha256(exe.read_bytes()).hexdigest()!="e7e7fb30477f717e6f55f9180a70386c62677ef8a4d4d1a5d948f4098aa3eb99":
        raise ValueError("Invalid FFmpeg binary")
    exe.chmod(0o755)
    exe.replace(dest/"ffmpeg")

