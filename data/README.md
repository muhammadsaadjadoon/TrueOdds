# Data

The three samples are in `backend/samples`. `scripts/prepare_data.py` builds them.

| File | Rows | Event | Source |
|---|---:|---:|---|
| `refunds.parquet` | 80,000 | 11.8% | [Consumer Complaint Database](https://www.consumerfinance.gov/data-research/consumer-complaints/), Consumer Financial Protection Bureau. A random sample. The event is `money_back`. |
| `deposits.parquet` | 41,188 | 11.3% | [Bank Marketing](https://archive.ics.uci.edu/dataset/222/bank+marketing), UCI Machine Learning Repository, CC BY 4.0. The event is `subscribed`. |
| `scores.parquet` | 30,000 | 32.9% | Invented. Finished chances of a model that exaggerates. The event is `repaid_late`. |

**Refunds.** `company_cases_30d` and `company_refund_rate` use only complaints from before the day of the case.

**Deposits.** The length of the call (`duration`) was removed, because it is only known when the call is over. Please cite: S. Moro, P. Cortez, P. Rita (2014), *A Data-Driven Approach to Predict the Success of Bank Telemarketing*, Decision Support Systems 62.

**Scores.** The region West has a second problem that one repair for everybody cannot solve. It is there to test the page Groups.
