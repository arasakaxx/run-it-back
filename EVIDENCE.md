# Evidence on Stellar testnet

Every line below was written by a script after it checked the claim on testnet;
run the scripts to get your own. The accounts are fresh and scripted, and the
runs come from `tools/solver.mjs`: this shows that the contracts work, not that
people have used them. Testnet is reset from time to time, and then these links
stop working.

## The whole story on a hub of its own

<!-- begin demo -->
Written by `npm run demo -- --save` on 2026-12-23.

### Five new accounts from friendbot, 10,000 test XLM each


### A new hub and engine, from the Wasm files in this repository

- Hub: [`CCSZS7BEDEISF55MSUOU7FCZONKAIAAGOOUHFS2LNO22IXUSL7VUBHRF`](https://stellar.expert/explorer/testnet/contract/CCSZS7BEDEISF55MSUOU7FCZONKAIAAGOOUHFS2LNO22IXUSL7VUBHRF)
- Hub created: [`5491efe22260372c46d15e6fa390f79b13243660a61fc7b717b4bb941ea16b79`](https://stellar.expert/explorer/testnet/tx/5491efe22260372c46d15e6fa390f79b13243660a61fc7b717b4bb941ea16b79)

### The creator publishes two levels by clearing them, with 100 XLM on each

- First Lantern: [`CAY22VUNTJAC7M77QGQSCD5CM4IRJASH7ILL4WOEENZOGEPLXZDH522C`](https://stellar.expert/explorer/testnet/contract/CAY22VUNTJAC7M77QGQSCD5CM4IRJASH7ILL4WOEENZOGEPLXZDH522C)
- Published "First Lantern"; the contract replayed its creator's clear of 626 ticks (5.8M instructions, 0.2803 XLM fee): [`5744d1b629bc19a53875c36a0e0d8a28341a732f5315d16dc8690c054e9fe3c7`](https://stellar.expert/explorer/testnet/tx/5744d1b629bc19a53875c36a0e0d8a28341a732f5315d16dc8690c054e9fe3c7)
- Thorns in the Tea Rows: [`CB4OD2OQHUE6BL7MIGJYED26GIHILBDZI4NIXUFOB4USWTTROAC7XCZ5`](https://stellar.expert/explorer/testnet/contract/CB4OD2OQHUE6BL7MIGJYED26GIHILBDZI4NIXUFOB4USWTTROAC7XCZ5)
- Published "Thorns in the Tea Rows"; the contract replayed its creator's clear of 714 ticks (6.3M instructions, 0.2781 XLM fee): [`542451abb2028f9bad1c68460f75124894c1777af96fd8d6b9fc5e2baab5132b`](https://stellar.expert/explorer/testnet/tx/542451abb2028f9bad1c68460f75124894c1777af96fd8d6b9fc5e2baab5132b)
- A level its creator has not cleared cannot be published: refused in simulation with NotCleared, nothing to send.

### Ben hands in a copy of the creator's run

- Committed a hash of a run (0.8M instructions, 0.0006 XLM fee): [`65a94c2529f7d066d1b4c3ea66305b48b3fa8a23b57f3fe39e82387bc9878920`](https://stellar.expert/explorer/testnet/tx/65a94c2529f7d066d1b4c3ea66305b48b3fa8a23b57f3fe39e82387bc9878920)
- REJECTED a copy, committed after the original: failed with NotFaster (#13): [`241904b0257d866da8fb67bfa2a6d3833c722081e8e6414b46f46ccf6f43d533`](https://stellar.expert/explorer/testnet/tx/241904b0257d866da8fb67bfa2a6d3833c722081e8e6414b46f46ccf6f43d533)

### Cleo hands in a run that stops one input short of the goal

- Committed a hash of a run (0.8M instructions, 0.0006 XLM fee): [`b4eca2275effedd0421f931913846ad20b8ddb238a303e5e33669ba4241e833a`](https://stellar.expert/explorer/testnet/tx/b4eca2275effedd0421f931913846ad20b8ddb238a303e5e33669ba4241e833a)
- REJECTED a run that does not clear: failed with NotCleared (#5): [`b54d582d5dcedcbe6713785d1f8526c15f7efae8e94615b56aefc5064f3f22c6`](https://stellar.expert/explorer/testnet/tx/b54d582d5dcedcbe6713785d1f8526c15f7efae8e94615b56aefc5064f3f22c6)

### Ana really is faster: she commits, then reveals

- Committed a hash of a run (0.8M instructions, 0.0006 XLM fee): [`3e2844d30913f41d96fc382777fc2b081bd7a92358e28a27ac4e85e21df32bdf`](https://stellar.expert/explorer/testnet/tx/3e2844d30913f41d96fc382777fc2b081bd7a92358e28a27ac4e85e21df32bdf)
- Revealed; the contract replayed the run and moved the record (4.1M instructions, 0.0010 XLM fee): [`bd43f3e58e0085c65bfef66bfac91792813c3f3ba92a7e99e9bb61e8f5762264`](https://stellar.expert/explorer/testnet/tx/bd43f3e58e0085c65bfef66bfac91792813c3f3ba92a7e99e9bb61e8f5762264)
- The record went from 626 to 515 ticks (60 per second).

### Somebody proposes an engine with different gravity, and the gate refuses it

- Proposed the bad engine: [`0401f5c3ab1a426b78be9dd8833413c40f367072577591b3a7c0a51071ca97c7`](https://stellar.expert/explorer/testnet/tx/0401f5c3ab1a426b78be9dd8833413c40f367072577591b3a7c0a51071ca97c7)
- REJECTED activation of the bad engine: failed with EngineBreaksRecord (#18): [`c1026c281a75bdb03f562dbf245a5c1318fbd16e48c99ee6bbebe00b9ed06acd`](https://stellar.expert/explorer/testnet/tx/c1026c281a75bdb03f562dbf245a5c1318fbd16e48c99ee6bbebe00b9ed06acd)
- The gate replayed Ana's 515-tick record on it: the same buttons now give a run that has not reached the goal when they run out.

### An engine with the same behaviour is accepted, and every level moves in one transaction

- Proposed engine version 2: [`859a6964d7d8bdaa31f788fc6be62b1d5a8adfc26924ca88e66384008b3cc48a`](https://stellar.expert/explorer/testnet/tx/859a6964d7d8bdaa31f788fc6be62b1d5a8adfc26924ca88e66384008b3cc48a)
- ACCEPTED activation: 2 records replayed on the new engine, then all levels switched (8.7M instructions, 0.0009 XLM fee): [`b9ad72fa0484bd944f9271574176c0caa0519a80eed2fe7e3d9e0ae4163c4727`](https://stellar.expert/explorer/testnet/tx/b9ad72fa0484bd944f9271574176c0caa0519a80eed2fe7e3d9e0ae4163c4727)

### The deadlines have passed, and anyone can have the pots paid out

- Settled "First Lantern": 100 XLM paid to Ana, the record holder (1.2M instructions, 0.0011 XLM fee): [`07526ec856629b66d34b93cf0c9bd1dbfb5d0eecdfc2ae4023079d30cb488033`](https://stellar.expert/explorer/testnet/tx/07526ec856629b66d34b93cf0c9bd1dbfb5d0eecdfc2ae4023079d30cb488033)
- Settled "Thorns in the Tea Rows": 100 XLM paid back to the creator, whom nobody beat (1.2M instructions, 0.0011 XLM fee): [`7a5f220b38d7423169d5ca80f954cc4f61e520205c1b0bd448e6d9f2d20439bb`](https://stellar.expert/explorer/testnet/tx/7a5f220b38d7423169d5ca80f954cc4f61e520205c1b0bd448e6d9f2d20439bb)
- A pot cannot be paid twice: refused in simulation with AlreadySettled, nothing to send.
<!-- end demo -->

## Upgrading a full hub

<!-- begin full hub -->
Written by `node scripts/fill-hub.mjs --save` on 2026-12-23.

- Hub: [`CDKU3OKCFLJAIYVYJ7TBFHU5KQAXYKH64IGANMKJT7CEJT5GO2EBW5WK`](https://stellar.expert/explorer/testnet/contract/CDKU3OKCFLJAIYVYJ7TBFHU5KQAXYKH64IGANMKJT7CEJT5GO2EBW5WK), with the largest limits a hub accepts.
- 30 levels open, every slot taken, each with a 600-tick record on the most expensive level we know; 900 XLM locked. One more level is refused with TooManyOpenLevels.
- Two of them were published at the same moment by two accounts; 1 of the calls had to be simulated again, and both went through.
- Activation of engine version 2: all 30 records replayed and all levels switched in one transaction, **205.0M instructions** of the 400M allowed, 94 footprint entries of 400, 8.4 KB of 129: [`ad8e45e7b8b74959b8003d75dafe89f86aaed5547e1590d8e718b708e372c3b2`](https://stellar.expert/explorer/testnet/tx/ad8e45e7b8b74959b8003d75dafe89f86aaed5547e1590d8e718b708e372c3b2)
<!-- end full hub -->

## The standing deployment

<!-- begin deployment -->
Written by `npm run deploy` on 2026-12-23.

- Hub: [`CCHFFG5VMF6WUD54DR7RBFQ76CXENTXVHBSPHK6GAFFJR5PMG6XJKPWE`](https://stellar.expert/explorer/testnet/contract/CCHFFG5VMF6WUD54DR7RBFQ76CXENTXVHBSPHK6GAFFJR5PMG6XJKPWE), created in [`c7f7971c07d2740fd865b8d35319eb098789c2243d177257c4fddcea81a15a05`](https://stellar.expert/explorer/testnet/tx/c7f7971c07d2740fd865b8d35319eb098789c2243d177257c4fddcea81a15a05)
- First Lantern: [`CB74MY5U4BXNWZKOGDGHMTDK6KB4CJYIGQZHPQZAAB4OFQASEQICXCAU`](https://stellar.expert/explorer/testnet/contract/CB74MY5U4BXNWZKOGDGHMTDK6KB4CJYIGQZHPQZAAB4OFQASEQICXCAU), published in [`f416c3bfd963673a27b1de07a0a13bc1e00c9dd8cbe81b70eb013647f80fbbf3`](https://stellar.expert/explorer/testnet/tx/f416c3bfd963673a27b1de07a0a13bc1e00c9dd8cbe81b70eb013647f80fbbf3)
- Thorns in the Tea Rows: [`CABO2APZKDTM7PQFREKOBDYD5MJTTGIK7VN7SDPTIVZO6ZHP4HPL4HZQ`](https://stellar.expert/explorer/testnet/contract/CABO2APZKDTM7PQFREKOBDYD5MJTTGIK7VN7SDPTIVZO6ZHP4HPL4HZQ), published in [`1ef797ec40f6ee2b732bda9a82dd716f649b49ab4ef1f6024bb363ccbf0eb9d6`](https://stellar.expert/explorer/testnet/tx/1ef797ec40f6ee2b732bda9a82dd716f649b49ab4ef1f6024bb363ccbf0eb9d6)
- Water Tower Row: [`CDWZADESKN4YGWTBVYEU6CJ32VXMGNEQR4JY4URZXJVODJRLVXD2YQWH`](https://stellar.expert/explorer/testnet/contract/CDWZADESKN4YGWTBVYEU6CJ32VXMGNEQR4JY4URZXJVODJRLVXD2YQWH), published in [`080b5c012deea940fdde29fa6543493c8248ad3caff2973dd9947b952db53a6e`](https://stellar.expert/explorer/testnet/tx/080b5c012deea940fdde29fa6543493c8248ad3caff2973dd9947b952db53a6e)
- Firefly Errand: [`CC7TUJCP5TDX6NF5DY4EFE2WK4UMLM6JHUGGBO2Q6LKWIZSZDJW6YFZX`](https://stellar.expert/explorer/testnet/contract/CC7TUJCP5TDX6NF5DY4EFE2WK4UMLM6JHUGGBO2Q6LKWIZSZDJW6YFZX), published in [`19aabe2f5247bc60c5b4c4c7380634747177128fc85df5b9e3b2f4f1a510a228`](https://stellar.expert/explorer/testnet/tx/19aabe2f5247bc60c5b4c4c7380634747177128fc85df5b9e3b2f4f1a510a228)
- Cable Car at Midnight: [`CC3XM4Z652VF7Y5MLGO6EOD37ENF6DRCCC6IEOZ42IOUYED3PSNU4JCZ`](https://stellar.expert/explorer/testnet/contract/CC3XM4Z652VF7Y5MLGO6EOD37ENF6DRCCC6IEOZ42IOUYED3PSNU4JCZ), published in [`91a868faad8a1f43e5f519bb6af91c90a3ec59e22c5b5ee8f64b6e9cd5eacb2c`](https://stellar.expert/explorer/testnet/tx/91a868faad8a1f43e5f519bb6af91c90a3ec59e22c5b5ee8f64b6e9cd5eacb2c)
- Tin Roof Shortcut: [`CB4HJJRRBFWWF725V46A2ORJNMPRKP6OQSSY56MNSUNNAATYZGK3ZOJL`](https://stellar.expert/explorer/testnet/contract/CB4HJJRRBFWWF725V46A2ORJNMPRKP6OQSSY56MNSUNNAATYZGK3ZOJL), published in [`715102f56213fa724658049be4cdea5386468b8a5581449be53ec9b6d00b78b5`](https://stellar.expert/explorer/testnet/tx/715102f56213fa724658049be4cdea5386468b8a5581449be53ec9b6d00b78b5)
- Night Market Alley: [`CDQX2QLL7DLILNUGFWMZES6SZ7O4XCFRFNLBEAKMPFGN6FYBPWNTKLBP`](https://stellar.expert/explorer/testnet/contract/CDQX2QLL7DLILNUGFWMZES6SZ7O4XCFRFNLBEAKMPFGN6FYBPWNTKLBP), published in [`f41f6709942500e8c17ed4e89708d11a3bd871a54ce26e7eb2c0731ab513ebf0`](https://stellar.expert/explorer/testnet/tx/f41f6709942500e8c17ed4e89708d11a3bd871a54ce26e7eb2c0731ab513ebf0)
- One Breath to the Peak: [`CDI25NLBIM5ZBJ6DIRVYNG726LDNCV6NHMGFMX4MJ35OUWCEHW4MJI2M`](https://stellar.expert/explorer/testnet/contract/CDI25NLBIM5ZBJ6DIRVYNG726LDNCV6NHMGFMX4MJ35OUWCEHW4MJI2M), published in [`0cf3c576affb3943fa2c3a4dc34fde08ffa472bcbf432c69824e5499c93a6e5f`](https://stellar.expert/explorer/testnet/tx/0cf3c576affb3943fa2c3a4dc34fde08ffa472bcbf432c69824e5499c93a6e5f)
<!-- end deployment -->

## The same engine everywhere

<!-- begin parity -->
Written by `node scripts/parity.mjs --testnet` on 2026-12-23.

- Native Rust and Wasm in Node agree on 1032 cases.
- The deployed contract agrees on 62 of them, simulated by the RPC server.
- Transaction: First Lantern, best, 515 ticks, 3.04M instructions charged: [`2230498c3f7fb069d4865323e7dae1bb73900e811895c7831651f6d201992d52`](https://stellar.expert/explorer/testnet/tx/2230498c3f7fb069d4865323e7dae1bb73900e811895c7831651f6d201992d52)
- Transaction: One Breath to the Peak, best, 456 ticks, 3.27M instructions charged: [`3f10892cfbbd0f7f571146ee258a84b5a23891dc727b000cba543471cf9c56dc`](https://stellar.expert/explorer/testnet/tx/3f10892cfbbd0f7f571146ee258a84b5a23891dc727b000cba543471cf9c56dc)
- Transaction: heaviest 3600, 3600 ticks, 30.67M instructions charged: [`adcf74f1ba0d185e7a5b1f0bfcd90b2a90f9bd654c87a9ec36e74c2852ab275f`](https://stellar.expert/explorer/testnet/tx/adcf74f1ba0d185e7a5b1f0bfcd90b2a90f9bd654c87a9ec36e74c2852ab275f)
<!-- end parity -->
