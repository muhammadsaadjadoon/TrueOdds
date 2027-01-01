# Are the chances of a model true, and can they be repaired?

Lab problem 12: assess the calibration of classifiers. Apply Platt scaling and isotonic regression. Measure the improvement quantitatively.

| Task | Where |
|---|---|
| Assess calibration | Sections 2 and 3 |
| Platt scaling and isotonic regression | Section 4 |
| Measure the improvement | Sections 5 and 6 |

## 1. Data and split

| Problem | Train | Calibrate | Test | Split |
|---|---:|---:|---:|---|
| Refunds | 40,000 | 16,000 | 24,000 | by time |
| Deposits | 20,594 | 8,237 | 12,357 | random |
| Overconfident scores | already trained | 15,000 | 15,000 | by time |

Refunds and deposits are real. The overconfident scores are invented. Sources are in [data/README.md](../data/README.md).

The repair learns from cases that the model has never seen. All numbers below come from the test part, which taught nobody. The recommended pair of model and method is chosen with 5-fold cross-validation inside the calibration part.

## 2. How calibration is measured

- **Reliability diagram:** test cases are sorted by chance and cut into 15 equally large groups. Each group compares the average promise with the real share.
- **Calibration error (ECE):** the average distance in these groups, in points.
- **Brier score:** the mean squared distance between chance and outcome. It falls with honest chances and with more knowledge.
- **Log loss and slope of the log-odds:** a slope below 1 means that the model exaggerates.
- **Luck:** even a perfect model shows some error. Outcomes are drawn 500 times from the chances of the model to see how much.
- **Ranges:** every improvement gets a 95% range from paired redraws of the test cases.

## 3. Before the repair

Calibration error of the raw chances, and after each method, in points. The smallest in each row is bold.

### Refunds

| Model | Raw | Platt | Isotonic | Beta | Temperature |
|---|---:|---:|---:|---:|---:|
| Logistic regression | **1.1** | 1.9 | 1.5 | 1.6 | 1.9 |
| Naive Bayes | 47.1 | 1.0 | **0.9** | **0.9** | 39.9 |
| Random forest | 2.3 | 1.2 | 1.1 | **1.0** | 1.3 |
| Boosted trees | 2.9 | **1.7** | 2.0 | 1.8 | 2.7 |

### Deposits

| Model | Raw | Platt | Isotonic | Beta | Temperature |
|---|---:|---:|---:|---:|---:|
| Logistic regression | 1.4 | 1.4 | **0.9** | 1.4 | 1.4 |
| Naive Bayes | 13.3 | 1.0 | **0.8** | **0.8** | 12.9 |
| Random forest | 2.2 | 2.1 | **1.0** | 1.4 | 2.4 |
| Boosted trees | 3.0 | 1.7 | **0.8** | 1.6 | 3.2 |

### Overconfident scores

| Model | Raw | Platt | Isotonic | Beta | Temperature |
|---|---:|---:|---:|---:|---:|
| Finished scores | 9.7 | 1.5 | **1.2** | 1.5 | 4.3 |

**Naive Bayes** treats related columns as independent and counts the same hint several times. Its slope is 0.08 on the refunds. **Boosted trees** run here without early stopping, remember their training cases and exaggerate (slope 0.62). **Logistic regression** is close to honest, because it is trained with the log loss.

## 4. The repairs

| Method | What it learns | Shape |
|---|---|---|
| Platt scaling | Two numbers on the log-odds | Stretch and shift |
| Isotonic regression | Any rising staircase (pool adjacent violators) | Free |
| Beta calibration | Three numbers, for the low and the high end | Two bends |
| Temperature scaling | One number | Stretch only |

All four are written from scratch in `backend/trueodds/engine/calibrate.py`. The tests compare them with known answers.

## 5. The improvement

A negative change is an improvement. When the range does not contain 0, luck is an unlikely reason.

### Refunds

| Model | Method | ECE before | ECE after | Change (95% range) | Brier before | Brier after | Change (95% range) |
|---|---|---:|---:|---:|---:|---:|---:|
| Logistic regression | Platt | 1.1 | 1.9 | +0.8 (+0.1 to +1.2) | 0.0889 | 0.0891 | +0.0002 (−0.0001 to +0.0005) |
| Logistic regression | Isotonic | 1.1 | 1.5 | +0.4 (−0.3 to +0.8) | 0.0889 | 0.0893 | +0.0004 (−0.0000 to +0.0008) |
| Naive Bayes | Platt | 47.1 | 1.0 | −46.1 (−46.9 to −45.1) | 0.4703 | 0.0966 | −0.3737 (−0.3806 to −0.3666) |
| Naive Bayes | Isotonic | 47.1 | 0.9 | −46.1 (−46.9 to −45.2) | 0.4703 | 0.0965 | −0.3738 (−0.3806 to −0.3667) |
| Random forest | Platt | 2.3 | 1.2 | −1.2 (−1.6 to −0.5) | 0.0903 | 0.0899 | −0.0004 (−0.0007 to −0.0001) |
| Random forest | Isotonic | 2.3 | 1.1 | −1.2 (−1.7 to −0.5) | 0.0903 | 0.0903 | −0.0000 (−0.0004 to +0.0003) |
| Boosted trees | Platt | 2.9 | 1.7 | −1.1 (−1.4 to −0.9) | 0.0938 | 0.0920 | −0.0018 (−0.0022 to −0.0015) |
| Boosted trees | Isotonic | 2.9 | 2.0 | −0.9 (−1.2 to −0.5) | 0.0938 | 0.0923 | −0.0015 (−0.0018 to −0.0011) |

### Deposits

| Model | Method | ECE before | ECE after | Change (95% range) | Brier before | Brier after | Change (95% range) |
|---|---|---:|---:|---:|---:|---:|---:|
| Logistic regression | Platt | 1.4 | 1.4 | +0.0 (−0.0 to +0.0) | 0.0795 | 0.0795 | +0.0000 (−0.0000 to +0.0000) |
| Logistic regression | Isotonic | 1.4 | 0.9 | −0.5 (−1.1 to +0.2) | 0.0795 | 0.0794 | −0.0001 (−0.0005 to +0.0002) |
| Naive Bayes | Platt | 13.3 | 1.0 | −12.3 (−12.8 to −11.4) | 0.1400 | 0.0855 | −0.0546 (−0.0585 to −0.0505) |
| Naive Bayes | Isotonic | 13.3 | 0.8 | −12.4 (−12.7 to −11.7) | 0.1400 | 0.0851 | −0.0549 (−0.0589 to −0.0507) |
| Random forest | Platt | 2.2 | 2.1 | −0.1 (−0.5 to +0.5) | 0.0795 | 0.0795 | −0.0000 (−0.0003 to +0.0003) |
| Random forest | Isotonic | 2.2 | 1.0 | −1.2 (−1.5 to −0.7) | 0.0795 | 0.0794 | −0.0002 (−0.0005 to +0.0002) |
| Boosted trees | Platt | 3.0 | 1.7 | −1.3 (−1.8 to −0.6) | 0.0838 | 0.0822 | −0.0015 (−0.0023 to −0.0008) |
| Boosted trees | Isotonic | 3.0 | 0.8 | −2.2 (−2.4 to −1.5) | 0.0838 | 0.0822 | −0.0016 (−0.0023 to −0.0009) |

### Overconfident scores

| Model | Method | ECE before | ECE after | Change (95% range) | Brier before | Brier after | Change (95% range) |
|---|---|---:|---:|---:|---:|---:|---:|
| Finished scores | Platt | 9.7 | 1.5 | −8.2 (−8.9 to −7.0) | 0.1895 | 0.1770 | −0.0125 (−0.0141 to −0.0108) |
| Finished scores | Isotonic | 9.7 | 1.2 | −8.5 (−9.2 to −7.2) | 0.1895 | 0.1776 | −0.0119 (−0.0135 to −0.0102) |

The recommended pairs:

| Problem | Cases | Recommended | Error before | Error after | Error of a perfect model, by luck | Brier before | Brier after |
|---|---:|---|---:|---:|---:|---:|---:|
| Refunds | 80,000 | Random forest, temperature | 2.3 | **1.3** | 0.5 | 0.0903 | 0.0900 |
| Deposits | 41,188 | Random forest, isotonic | 2.2 | **1.0** | 0.6 | 0.0795 | 0.0794 |
| Overconfident scores | 30,000 | Finished scores, Platt | 9.7 | **1.5** | 1.1 | 0.1895 | 0.1770 |

The Brier score moves less than the calibration error, because most of it is uncertainty that no repair can remove. For the recommended forest on the deposits, the change of the Brier score could be luck, while the calibration error clearly falls.

**The ranking stays.** Platt scaling keeps the order of the cases. Isotonic regression gives many cases the same chance, so the AUC can fall a little (deposits, forest: 0.782 to 0.779). Naive Bayes loses 0.005 on the refunds, because many of its chances are so close to 0 or 1 that the repair treats them as equal.

## 6. How many cases does a repair need?

Brier score on the test cases after a repair with only some calibration cases, on average over many draws.

### Overconfident scores

| Cases | Platt | Isotonic | Temperature |
|---:|---:|---:|---:|
| 30 | 0.1887 | 0.1952 | 0.1847 |
| 60 | 0.1838 | 0.1896 | 0.1810 |
| 125 | 0.1801 | 0.1845 | 0.1804 |
| 250 | 0.1781 | 0.1806 | 0.1795 |
| 500 | 0.1777 | 0.1799 | 0.1795 |
| 1,000 | 0.1772 | 0.1787 | 0.1792 |
| 2,000 | 0.1770 | 0.1781 | 0.1791 |
| 4,000 | 0.1770 | 0.1778 | 0.1791 |
| 8,000 | 0.1770 | 0.1775 | 0.1791 |

Without a repair: 0.1895.

### Refunds, random forest

| Cases | Platt | Isotonic | Temperature |
|---:|---:|---:|---:|
| 30 | 0.0972 | 0.1042 | 0.0935 |
| 60 | 0.0929 | 0.0971 | 0.0922 |
| 125 | 0.0916 | 0.0970 | 0.0908 |
| 250 | 0.0907 | 0.0938 | 0.0902 |
| 500 | 0.0903 | 0.0928 | 0.0902 |
| 1,000 | 0.0901 | 0.0917 | 0.0901 |
| 2,000 | 0.0899 | 0.0908 | 0.0900 |
| 4,000 | 0.0899 | 0.0908 | 0.0900 |
| 8,000 | 0.0899 | 0.0905 | 0.0901 |

Without a repair: 0.0903.

When the mistake is large, 30 cases are enough for Platt scaling. When the mistake is small, a repair with few cases does damage. Isotonic regression is the weakest with few cases in both tables. Its staircase follows the noise.

## 7. Which one to use

1. **Measure first.** Logistic regression on the refunds needed no repair, and Platt scaling made it worse.
2. **Below about 1,000 calibration cases:** Platt scaling.
3. **With many cases:** compare both. On the deposits, isotonic regression had the smallest calibration error for three of four models, and was practically as good as the best for the fourth. On the refunds, no method was best for every model.
4. **Keep watching.** See the next section.

## 8. Limits

- **The world moved.** Money was paid back in 8.9% of the calibration cases, but in 11.6% of the newer test cases. This is why no method reaches the level of luck on the refunds.
- **Groups.** 14 of 60 groups of refunds still get wrong chances after the repair (before: 24). In the invented scores, the region West is promised 41.8% and gets 34.7%. One repair for everybody cannot solve this.
- The calibration error depends on the number of groups. The Brier score and the log loss do not.

## 9. Repeat it

```bash
cd backend
python ../scripts/make_results.py
```

## Sources

- J. Platt (1999). Probabilistic Outputs for Support Vector Machines. Advances in Large Margin Classifiers.
- B. Zadrozny, C. Elkan (2002). Transforming Classifier Scores into Accurate Multiclass Probability Estimates. KDD.
- A. Niculescu-Mizil, R. Caruana (2005). Predicting Good Probabilities with Supervised Learning. ICML.
- C. Guo, G. Pleiss, Y. Sun, K. Q. Weinberger (2017). On Calibration of Modern Neural Networks. ICML.
- M. Kull, T. Silva Filho, P. Flach (2017). Beta calibration. AISTATS.

© 2027 Muhammad Saad Jadoon. All rights reserved.
