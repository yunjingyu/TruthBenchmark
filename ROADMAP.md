# Truth Benchmark Roadmap

**Planned updates · No ETA**

These are the directions I’m exploring for Truth Benchmark. There’s no release date yet, and the details may change as development progresses.

## How I hope people will use Truth Benchmark

Someone who usually ran llama.cpp with the default settings spotted a leaderboard entry from a machine similar to theirs. They asked me to help them match the settings in that run. Their decode speed improved, and they were happy enough with the result to run the benchmark themselves.

That’s one of the reasons I built Truth Benchmark. I want people to be able to look at the results and answer questions like these.

- Am I getting the performance I should expect from my hardware?
- Would moving from IQ3 to Q4 improve answer quality enough to justify the extra memory?
- How much faster could I run this model with a different inference engine?
- What difference would a GPU upgrade make for the model I actually use?

If someone has already found a setup that works well, we shouldn’t all have to repeat the same trial and error.

## Hardware-specific recommendations

**Planned · No ETA**

I plan to use community submissions to recommend operating systems, inference engines and versions, models, quantization formats and bit depths, KV cache settings, context lengths, and other runtime options.

I want you to be able to find runs on hardware like yours, see which settings might improve your results, and compare speed and answer quality side by side. That could help you choose a model and quantization that fit your VRAM or estimate what a hardware upgrade might change.

The goal is to show the measurements behind each recommendation so you can judge how closely they match your setup.

## Truth ThinkQ

**In development · No ETA**

Truth ThinkQ will take a different approach from Truth 200 and Truth Challenge 150. I’m developing tasks based on real work to evaluate how models approach problems, what actions they take, and whether their reports match what they actually did.

Some examples of behavior I want to test for include the following.

- Reporting a fix when the problem still occurs
- Completing only part of a request and claiming the whole task is done
- Stopping before checking whether the result works
- Repeatedly adding temporary workarounds while leaving the underlying bug in place
- Changing the user’s requirements or constraints without asking

I’ll share more about the tasks and scoring as development progresses.

## Why your results matter

**You don’t have to be #1 to submit a result.**

For hardware recommendations to be useful, I need everyday runs alongside the fastest ones. Results from older GPUs, budget cards, default settings, and different quantization formats all help. Even a run that fell short of your expectations can give someone else a useful point of comparison.

What seems ordinary to you might be exactly what someone with the same hardware needs.

Thank you to everyone who has taken the time to run benchmarks and share results.

[View the world rankings and replay runs](https://yunjingyu.github.io/TruthBenchmark-Results/) · [Back to the README](README.md)
