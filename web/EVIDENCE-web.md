# Evidence: the web page on Stellar testnet

Written by `npm run test:web -- --live` on 2026-12-23, after every check passed. A test script pressed
the keys, with runs from `tools/solver.mjs`; the transactions were made and signed by the page.

Hub made for this test: [`CDLU6OQVWH4JX7C2O7T7HYJEFCYZUB2JXGEAR4YJBFGBUJUTCP56T44J`](https://stellar.expert/explorer/testnet/contract/CDLU6OQVWH4JX7C2O7T7HYJEFCYZUB2JXGEAR4YJBFGBUJUTCP56T44J)

- "First Steps" published by a script with a prize of 250 XLM: [`5bfc129f192db428501f3450979d2d2a4bf1750650cceaa2fe19b97b061d9462`](https://stellar.expert/explorer/testnet/tx/5bfc129f192db428501f3450979d2d2a4bf1750650cceaa2fe19b97b061d9462)
- The page sealed a run (commit): [`23f2f8da80f8540938a93b73bc92fbd155cd84a03dc8be5025b7e02e557ecb38`](https://stellar.expert/explorer/testnet/tx/23f2f8da80f8540938a93b73bc92fbd155cd84a03dc8be5025b7e02e557ecb38)
- After the tab was closed and opened again, the page opened the run (reveal); the contract replayed 200 ticks and moved the record: [`9e90a8c5807405226b5a0b69cff205455a9c5023ccf9fcfef0d9c3619b50b241`](https://stellar.expert/explorer/testnet/tx/9e90a8c5807405226b5a0b69cff205455a9c5023ccf9fcfef0d9c3619b50b241)
- The page published a level drawn in its editor, with a prize of 30 XLM: [`c85d54f78e5640306a4c4aed7ef4a48c880ba38df0e4b75753833b3a40a88c6a`](https://stellar.expert/explorer/testnet/tx/c85d54f78e5640306a4c4aed7ef4a48c880ba38df0e4b75753833b3a40a88c6a)
- After the deadline, the page's Pay out button returned the prize, because nobody had beaten it: [`c98baf0ac9d3845f50b2921a341c74b2e241f7e3932992f86d47d43c0f682558`](https://stellar.expert/explorer/testnet/tx/c98baf0ac9d3845f50b2921a341c74b2e241f7e3932992f86d47d43c0f682558)
