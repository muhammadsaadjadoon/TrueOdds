<p align="center"><img src="frontend/public/logo.svg" width="92" alt=""></p>

<h1 align="center">TrueOdds</h1>

<p align="center">A web app that checks if a model means what it says, repairs its chances, and keeps watching them.</p>

<p align="center">
<a href="https://github.com/muhammadsaadjadoon/TrueOdds/actions/workflows/ci.yml"><img src="https://github.com/muhammadsaadjadoon/TrueOdds/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
<img src="https://img.shields.io/badge/Python-3.11%2B-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python">
<img src="https://img.shields.io/badge/FastAPI-Backend-009688?style=flat-square&logo=fastapi&logoColor=white" alt="FastAPI">
<img src="https://img.shields.io/badge/scikit--learn-ML-F7931E?style=flat-square&logo=scikitlearn&logoColor=white" alt="scikit-learn">
<img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=111" alt="React">
<img src="https://img.shields.io/badge/TypeScript-Web%20app-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript">
</p>

![TrueOdds: when it says 80%, does it happen 80 times](docs/screenshots/readme-feature.png)

A model says: this loan will be repaid late with 85%. Among 1,000 such loans, it really happened in 64%. The model ranks the loans well, but its numbers cannot be used for prices, limits or plans.

TrueOdds measures this distance, repairs it with Platt scaling, isotonic regression, beta calibration or temperature scaling, and tells you if the repair is more than luck. Then it scores new cases with honest chances and compares every promise with what really happened.

## What came out

| Problem | Cases | Recommended | Error before | Error after | Error of a perfect model, by luck | Brier before | Brier after |
|---|---:|---|---:|---:|---:|---:|---:|
| Refunds | 80,000 | Random forest, temperature | 2.3 | **1.3** | 0.5 | 0.0903 | 0.0900 |
| Deposits | 41,188 | Random forest, isotonic | 2.2 | **1.0** | 0.6 | 0.0795 | 0.0794 |
| Overconfident scores | 30,000 | Finished scores, Platt | 9.7 | **1.5** | 1.1 | 0.1895 | 0.1770 |

Error is the calibration error: the average distance between promise and reality in points, over 15 equally large groups. All numbers come from cases that taught neither the model nor the repair.

- **Platt and isotonic repair big mistakes.** Naive Bayes on the refunds goes from 47.1 to 1.0 and 0.9 points.
- **Not every model needs a repair.** Logistic regression on the refunds gets worse with Platt scaling: 1.1 to 1.9 points.
- **Isotonic regression needs many cases.** With 30 cases it is worse than no repair in all three problems.
- **Right on average can be wrong for a group.** After the repair, 14 of 60 groups of refunds still get wrong chances.

All results are in [docs/REPORT.md](docs/REPORT.md).

## Start

You need Python 3.11 or newer. The web part is already built, so Node.js is not needed.

**Windows:** double-click `start_windows.bat`.

**Any system:**

```bash
git clone https://github.com/muhammadsaadjadoon/TrueOdds.git
cd TrueOdds
python run.py
```

The first start installs the Python packages and takes a few minutes. Then the app opens at http://localhost:8000. You can look around as a guest.

In VS Code, open the folder and press `Ctrl+Shift+B`.

## Tour

### Dashboard

![Start with a ready example, or bring your own table](docs/screenshots/readme-dashboard.png)

**Let us see if your model means what it says.** Refund chances, a deposit campaign, and finished scores that exaggerate.

### The study

![The study is running: split, train, repair, measure, look for wrong groups](docs/screenshots/readme-study.png)

**Five steps, usually under a minute.** You can leave the page while it runs.

### Summary

![When it said 100%, it happened 100% of the time](docs/screenshots/readme-summary.png)

**The verdict in one sentence.** Promise and reality side by side, before and after the repair.

### Methods

![Every model with every repair, on the same untouched cases](docs/screenshots/readme-methods.png)

**Four models, four repairs, four measures.** Stronger blue is better within a row.

### Converter

![Your model says 80%. It is worth 91.7%](docs/screenshots/readme-converter.png)

**What a raw number is really worth.** Out of 100 such cases, about 92 end with the event.

### Handbook

![Build a dishonest model and watch the promises](docs/screenshots/readme-handbook.png)

**Everything about honest chances, in plain words.** Move the sliders, then make it honest.

### Settings

![Profile, password, appearance, API key and your data](docs/screenshots/readme-settings.png)

**Your account and your data.** Create an API key and score new cases from your own code.

## The app

| | |
|---|---|
| ![Summary](docs/screenshots/02-summary.png) **Summary.** The verdict in one sentence, before and after. | ![Reliability](docs/screenshots/03-reliability.png) **Reliability.** Every model and repair, with the share of luck. |
| ![Methods](docs/screenshots/04-methods.png) **Methods.** All models with all repairs, four measures, honest ranges. | ![Data needed](docs/screenshots/05-data-needed.png) **Data needed.** From how many cases on a repair helps. |
| ![Groups](docs/screenshots/06-groups.png) **Groups.** Who still gets wrong chances. | ![Monitor](docs/screenshots/07-monitor.png) **Monitor.** Promises and outcomes in real use. |
| ![Converter](docs/screenshots/08-converter.png) **Converter.** What a raw 80% is really worth. | ![Dark](docs/screenshots/09-dark.png) **Dark colours.** |

Also inside: predictions with their outcomes, a handbook with a model to play with, search with `Ctrl+K`, notifications, profiles, a [report](docs/screenshots/10-report.png) to print, and a Python script that repeats the repair without TrueOdds.

## Use your own data

CSV, Excel or Parquet, up to 100 MB. Two kinds of files work:

- **Finished scores:** one column with the chances of your model (0 to 1, or 0 to 100), and one with what happened.
- **A table of cases:** inputs and an outcome with two values. TrueOdds trains four models and checks all of them.

Switch off columns that are only known after the outcome. With a time column, the newest cases are the test.

## API

Create a key under Settings, then:

```python
import requests

r = requests.post(
    "http://localhost:8000/api/v1/projects/PROJECT_ID/predict",
    headers={"Authorization": "Bearer YOUR_KEY"},
    json={"cases": [{"score": 0.8}]},
)
print(r.json()["results"])  # [{"id": 1, "raw": 0.8, "chance": 0.584}]
```

## Folders

```text
backend/trueodds/
├── engine/
│   ├── data.py       reads tables, splits them, turns them into numbers
│   ├── calibrate.py  Platt, isotonic, beta and temperature, written from scratch
│   ├── measure.py    errors, luck, paired ranges, reliability curves
│   ├── study.py      the whole study and the choice
│   └── codegen.py    the Python script to download
├── live.py           new cases, outcomes, and the monitor
├── api.py            accounts, projects, predictions, public API
└── jobs.py           runs studies in the background
backend/samples/      three files to start with (see data/README.md)
frontend/src/         React and TypeScript, charts drawn by hand
scripts/              builds the samples and the numbers of the report
```

```bash
cd backend  && pip install -r requirements-dev.txt && python -m pytest   # 41 tests
cd frontend && npm ci && npm test                                        # 8 tests
python run.py --build                                                    # after changes in frontend/src
```

## Limits

- Only outcomes with two values.
- A repair cannot give the model new knowledge. It only corrects the numbers.
- The repair is right for cases like those of the past. When the world changes, run the study again with new outcomes.

## Author

**Muhammad Saad Jadoon**, University of Haripur
[Portfolio](https://muhammadsaadjadoon.netlify.app) | [LinkedIn](https://www.linkedin.com/in/muhammad-saad-jadoon) | [GitHub](https://github.com/muhammadsaadjadoon)

© 2027 Muhammad Saad Jadoon. All rights reserved. This project is not open source.
