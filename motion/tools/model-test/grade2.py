"""Hidden tests for TASK 2. Usage: python grade2.py solution.py"""
import sys, importlib.util
spec = importlib.util.spec_from_file_location('sol', sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
f = m.parse_duration
ok = [("1h30m",5400),("2d 4h",187200),("1.5h",5400),("90s",90),("  1D2H3M4S  ",93784),("0.5m",30),("1d 1s",86401),
      ("2h 0.25m",7215),("1.4s",1),("1.6s",2),("10m",600),("3d",259200),("1h  30m",5400),("0s",0)]
bad = ["", "   ", "15", "5x", "1h1h", "30m1h", "-5m", "1h -5m", "h", "1.h", None, 42, "1h 30", "m30", "1hh", "1 h"]
p = t = 0
for s, want in ok:
    t += 1
    try: got = f(s); r = got == want and type(got) is int
    except Exception as e: got, r = repr(e), False
    p += r
    if not r: print('FAIL ok', repr(s), want, got)
for s in bad:
    t += 1
    try: got = f(s); r = False
    except ValueError: r = True
    except Exception as e: got, r = repr(e), False
    p += r
    if not r: print('FAIL bad', repr(s), got)
print(f'{p}/{t}')
