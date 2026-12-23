# Evidence: the web page on Stellar testnet

Written by `npm run test:web -- --live` on 2026-12-23, after every check passed. A test script pressed
the keys, with runs from `tools/solver.mjs`; the transactions were made and signed by the page.

Hub made for this test: [`CDL5CCYJ76DGXCXT6XE3VNKTQOL5E7ENCCRZEKSAWXN3L5YPACO6NMUS`](https://stellar.expert/explorer/testnet/contract/CDL5CCYJ76DGXCXT6XE3VNKTQOL5E7ENCCRZEKSAWXN3L5YPACO6NMUS)

- "First Steps" published by a script with a prize of 250 XLM: [`f75d3960eec52373aa79b9d9878390e2388f003e9a4a475a4786e1551c93b996`](https://stellar.expert/explorer/testnet/tx/f75d3960eec52373aa79b9d9878390e2388f003e9a4a475a4786e1551c93b996)
- The page sealed a run (commit): [`d8ce1d52789c55ff5fbdf144b76bc1626c500b65c374c039b1efba404ef7e3b0`](https://stellar.expert/explorer/testnet/tx/d8ce1d52789c55ff5fbdf144b76bc1626c500b65c374c039b1efba404ef7e3b0)
- After the tab was closed and opened again, the page opened the run (reveal); the contract replayed 200 ticks and moved the record: [`597ab6b9540ac0428b3e942ff58f626299de0fe970a38e4028c20775aadde62c`](https://stellar.expert/explorer/testnet/tx/597ab6b9540ac0428b3e942ff58f626299de0fe970a38e4028c20775aadde62c)
- The page published a level drawn in its editor, with a prize of 30 XLM: [`81de0326105e99b7d842f37cadea16a31348dc53a579b09c96e81f1d69bf4de3`](https://stellar.expert/explorer/testnet/tx/81de0326105e99b7d842f37cadea16a31348dc53a579b09c96e81f1d69bf4de3)
- After the deadline, the page's Pay out button returned the prize, because nobody had beaten it: [`733a4082720ccd703d23f02c0236521d121610577fa0214750d317ef17aa9472`](https://stellar.expert/explorer/testnet/tx/733a4082720ccd703d23f02c0236521d121610577fa0214750d317ef17aa9472)
