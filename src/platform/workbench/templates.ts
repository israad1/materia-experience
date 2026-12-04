/** Starter notebooks. Data that are not measurements are generated in the code and say so. */
export interface Template {
  id: string;
  title: string;
  summary: string;
  code: string;
}

export const TEMPLATES: Template[] = [
  {
    id: 'lj',
    title: 'Lennard-Jones potential and force',
    summary: 'numpy, matplotlib',
    code: `# The Lennard-Jones pair potential in reduced units (σ = ε = 1).
import numpy as np
import matplotlib.pyplot as plt

r = np.linspace(0.9, 3.0, 400)
U = 4 * (r**-12 - r**-6)
F = 24 * (2 * r**-13 - r**-7)        # F = -dU/dr

r_min = 2 ** (1 / 6)
print(f"Minimum at r = 2^(1/6) σ = {r_min:.6f} σ, depth U = {4*(r_min**-12 - r_min**-6):.6f} ε")

# Check the force against a central-difference derivative of U
h = 1e-6
U_of = lambda x: 4 * (x**-12 - x**-6)
dU = (U_of(r + h) - U_of(r - h)) / (2 * h)
print("max relative |F + dU/dr| / |F|:", (np.abs(F + dU) / np.maximum(np.abs(F), 1e-3)).max())

fig, ax = plt.subplots(figsize=(6, 3.6))
ax.plot(r, U, label="U(r) / ε")
ax.plot(r, F, "--", label="F(r) / (ε/σ)")
ax.axhline(0, color="0.6", lw=0.8)
ax.set_ylim(-3, 3); ax.set_xlabel("r / σ"); ax.legend()
`,
  },
  {
    id: 'eos',
    title: 'Fit a Birch–Murnaghan equation of state',
    summary: 'scipy.optimize.curve_fit, synthetic data',
    code: `# Third-order Birch–Murnaghan P(V) fit with parameter uncertainties.
# The data below are SYNTHETIC: generated from known parameters plus noise,
# so you can check that the fit recovers them.
import numpy as np
from scipy.optimize import curve_fit

def bm3(V, V0, B0, B1):
    x = (V0 / V) ** (2 / 3)
    return 1.5 * B0 * (x**3.5 - x**2.5) * (1 + 0.75 * (B1 - 4) * (x - 1))

rng = np.random.default_rng(2026)
true = dict(V0=74.7, B0=160.0, B1=4.2)          # Å³, GPa, dimensionless
V = np.linspace(0.78, 1.0, 14) * true["V0"]
P = bm3(V, **true) + rng.normal(0, 0.6, V.size)  # 0.6 GPa noise

popt, pcov = curve_fit(bm3, V, P, p0=[V.max(), 100, 4])
err = np.sqrt(np.diag(pcov))
for name, v, e, t in zip(["V0 (Å³)", "B0 (GPa)", "B0'"], popt, err, true.values()):
    print(f"{name:9s} = {v:8.3f} ± {e:6.3f}   (true {t})")
print("correlation(B0, B0') =", round(pcov[1, 2] / (err[1] * err[2]), 3))

import matplotlib.pyplot as plt
Vf = np.linspace(V.min(), V.max(), 200)
plt.figure(figsize=(6, 3.6))
plt.plot(V, P, "o", label="synthetic data")
plt.plot(Vf, bm3(Vf, *popt), label="BM3 fit")
plt.xlabel("V (Å³)"); plt.ylabel("P (GPa)"); plt.legend()
`,
  },
  {
    id: 'hydrogen',
    title: 'Hydrogen radial functions',
    summary: 'scipy.special, scipy.integrate',
    code: `# Radial wavefunctions of hydrogen (atomic units) and checks of
# normalisation and <r> = (3n² - l(l+1)) / 2.
import numpy as np
from math import factorial
from scipy.special import genlaguerre
from scipy.integrate import quad
import matplotlib.pyplot as plt

def R(n, l, r):
    rho = 2 * r / n
    N = np.sqrt((2 / n) ** 3 * factorial(n - l - 1) / (2 * n * factorial(n + l)))
    return N * np.exp(-rho / 2) * rho**l * genlaguerre(n - l - 1, 2 * l + 1)(rho)

plt.figure(figsize=(6, 3.6))
r = np.linspace(0, 30, 600)
for n, l in [(1, 0), (2, 0), (2, 1), (3, 0), (3, 2)]:
    norm = quad(lambda x: x**2 * R(n, l, x) ** 2, 0, np.inf)[0]
    mean = quad(lambda x: x**3 * R(n, l, x) ** 2, 0, np.inf)[0]
    print(f"n={n} l={l}: ∫r²R² dr = {norm:.8f}, <r> = {mean:.6f} (exact {(3*n*n - l*(l+1))/2})")
    plt.plot(r, r**2 * R(n, l, r) ** 2, label=f"{n}{'spdf'[l]}")
plt.xlabel("r (a₀)"); plt.ylabel("r²R²"); plt.legend()
`,
  },
  {
    id: 'debye',
    title: 'Debye heat capacity',
    summary: 'scipy.integrate.quad',
    code: `# Debye model of the lattice heat capacity per mole of atoms.
# θ_D for copper ≈ 343 K (Kittel, Introduction to Solid State Physics, 8th ed., ch. 5, Table 1).
import numpy as np
from scipy.integrate import quad
import matplotlib.pyplot as plt

R = 8.314462618  # J/(mol K)

def cv(T, theta):
    if T == 0:
        return 0.0
    x_D = theta / T
    integral = quad(lambda x: x**4 * np.exp(x) / np.expm1(x) ** 2, 0, x_D)[0]
    return 9 * R * (T / theta) ** 3 * integral

theta = 343.0
T = np.linspace(1, 600, 300)
C = np.array([cv(t, theta) for t in T])
print(f"C_V(300 K) = {cv(300, theta):.3f} J/(mol K); Dulong–Petit limit 3R = {3*R:.3f}")
print(f"Low-T check: C_V(5 K) / (12π⁴R/5 (T/θ)³) = {cv(5, theta) / (12*np.pi**4*R/5*(5/theta)**3):.5f}")

plt.figure(figsize=(6, 3.6))
plt.plot(T, C, label="Debye, θ_D = 343 K")
plt.axhline(3 * R, ls="--", color="0.5", label="3R")
plt.xlabel("T (K)"); plt.ylabel("C_V (J mol⁻¹ K⁻¹)"); plt.legend()
`,
  },
  {
    id: 'random-walk',
    title: 'Diffusion as a random walk',
    summary: 'numpy, Einstein relation',
    code: `# Many independent 3D random walkers: the mean-square displacement grows
# linearly, MSD = 6 D t, with D = a² / (6 τ) for steps of length a every τ.
import numpy as np
import matplotlib.pyplot as plt

rng = np.random.default_rng(1)
walkers, steps, a, tau = 2000, 400, 1.0, 1.0
dirs = rng.normal(size=(steps, walkers, 3))
dirs *= a / np.linalg.norm(dirs, axis=2, keepdims=True)
pos = np.cumsum(dirs, axis=0)
msd = (pos**2).sum(axis=2).mean(axis=1)
t = np.arange(1, steps + 1) * tau

D_fit = np.polyfit(t, msd, 1)[0] / 6
# Statistical error: repeat the fit on 10 independent groups of walkers.
groups = [np.polyfit(t, (pos[:, g::10] ** 2).sum(axis=2).mean(axis=1), 1)[0] / 6 for g in range(10)]
err = np.std(groups, ddof=1) / np.sqrt(10)
print(f"D from fit = {D_fit:.4f} ± {err:.4f}, theory a²/(6τ) = {a*a/(6*tau):.4f}")

plt.figure(figsize=(6, 3.6))
plt.plot(t, msd, label="simulated MSD")
plt.plot(t, 6 * (a * a / (6 * tau)) * t, "--", label="6Dt")
plt.xlabel("t / τ"); plt.ylabel("MSD / a²"); plt.legend()
`,
  },
  {
    id: 'ml',
    title: 'Machine learning: fit and its honest error',
    summary: 'scikit-learn, synthetic data, cross-validation',
    code: `# A small regression exercise on SYNTHETIC data with a known answer.
# Target: y = 3 x₁ - 2 x₂² + noise. We compare a linear model and a random forest
# and report cross-validated error, which is the number that matters.
import numpy as np
from sklearn.linear_model import LinearRegression
from sklearn.ensemble import RandomForestRegressor
from sklearn.model_selection import cross_val_score

rng = np.random.default_rng(0)
X = rng.uniform(-1, 1, size=(400, 2))
y = 3 * X[:, 0] - 2 * X[:, 1] ** 2 + rng.normal(0, 0.1, 400)

for name, model in [("linear", LinearRegression()), ("random forest", RandomForestRegressor(n_estimators=200, random_state=0))]:
    mae = -cross_val_score(model, X, y, cv=5, scoring="neg_mean_absolute_error")
    print(f"{name:14s} 5-fold MAE = {mae.mean():.3f} ± {mae.std():.3f}  (noise level 0.08)")

# Extrapolation: outside the training range, the forest cannot follow the trend.
Xo = np.array([[2.0, 0.0]])
rf = RandomForestRegressor(n_estimators=200, random_state=0).fit(X, y)
print(f"at x₁ = 2 (outside training data): true {3*2:.1f}, forest predicts {rf.predict(Xo)[0]:.2f}")
`,
  },
  {
    id: 'csv',
    title: 'Analyse your own CSV',
    summary: 'pandas; attach a file first',
    code: `# Attach a CSV file with the button above; it appears in /data.
import os
import pandas as pd

files = [f for f in os.listdir("/data") if f.lower().endswith((".csv", ".txt"))]
if not files:
    print("No file attached yet. Use 'Attach data' and run again.")
else:
    df = pd.read_csv(os.path.join("/data", files[0]), sep=None, engine="python")
    print(f"{files[0]}: {len(df)} rows, {len(df.columns)} columns")
    print(df.describe().T)
    num = df.select_dtypes("number")
    if num.shape[1] >= 2:
        ax = num.plot(x=num.columns[0], y=num.columns[1], style="o", figsize=(6, 3.6), legend=False)
        ax.set_ylabel(num.columns[1])
`,
  },
];
