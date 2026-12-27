# LoRA fine-tuning of the embedding model

`BAAI/bge-small-en-v1.5`, rank 8: 147,456 of 33,507,456 parameters trained on 12,000 generated queries in 3 minutes on a MacBook. 50 hand-written test queries, none of them in the training data; 14,223 products.

| | Precision@8, vectors only | Precision@8, with price filter | Hit@1, with price filter |
|---|---|---|---|
| Original | 68.5% | 87.2% | 94% |
| Fine-tuned | 69.0% | 92.5% | 94% |

With the price filter, 17 queries got better, 3 got worse and 30 stayed the same. Average change +5.3 points (95% interval +0.3 to +9.6).

| Query that changed | Original | Fine-tuned |
|---|---|---|
| printed a-line kurta under 1000 | 20% | 60% |
| floral dress | 50% | 88% |
| black kurta for women under 1500 | 75% | 100% |
| kurta set for women under 3000 | 75% | 100% |
| black skirt under 1000 | 75% | 100% |
| formal trousers for the office | 25% | 50% |
| embroidered kurta for women | 75% | 100% |
| sleeveless top | 75% | 100% |
| rust kurta | 75% | 100% |
| white cotton dupatta | 75% | 100% |
| yellow top under 800 | 88% | 100% |
| cotton straight kurta | 88% | 100% |
| black jeans for women under 1300 | 88% | 100% |
| black top under 900 | 88% | 100% |
| red top for women | 88% | 100% |
| banarasi silk saree for a wedding | 75% | 88% |
| printed co-ord set | 88% | 100% |
| lehenga for girls | 100% | 88% |
| off white kurta set | 62% | 50% |
| peach kurta with dupatta | 75% | 0% |
