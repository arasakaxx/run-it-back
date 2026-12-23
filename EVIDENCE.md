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

- admin: [`GB6WYW65S7BLBNLMEE2HW47OOPPORWJ5LVYI7NBHQNM4Z6FLTPJ4H65V`](https://stellar.expert/explorer/testnet/account/GB6WYW65S7BLBNLMEE2HW47OOPPORWJ5LVYI7NBHQNM4Z6FLTPJ4H65V)
- creator: [`GAM3SGNNUXVAT6B3LYTUVVZ3GYO4NSK4VX5G2JKGEPGYSZF5DMPM35WN`](https://stellar.expert/explorer/testnet/account/GAM3SGNNUXVAT6B3LYTUVVZ3GYO4NSK4VX5G2JKGEPGYSZF5DMPM35WN)
- ana: [`GDXR5QAFME6WH7TG7BBYZOYXGH5TWPAGO26HRR52HPJNMPMU6QPDYXO5`](https://stellar.expert/explorer/testnet/account/GDXR5QAFME6WH7TG7BBYZOYXGH5TWPAGO26HRR52HPJNMPMU6QPDYXO5)
- ben: [`GDJYFZLGYEH7LQRZGZ5J7C6AQWEK7NRAWIULPZTAHRVRSH5MYJ4GFO5F`](https://stellar.expert/explorer/testnet/account/GDJYFZLGYEH7LQRZGZ5J7C6AQWEK7NRAWIULPZTAHRVRSH5MYJ4GFO5F)
- cleo: [`GDPZCIY5AI3NHRHRP4ADZMUMDIVLBQR7NR6UOZRD2HO7BP4FZOX6SGZQ`](https://stellar.expert/explorer/testnet/account/GDPZCIY5AI3NHRHRP4ADZMUMDIVLBQR7NR6UOZRD2HO7BP4FZOX6SGZQ)

### A new hub and engine, from the Wasm files in this repository

- Hub: [`CCUZ42UEOXWBR5OUOHF2Y6J522Z6DOG5NHDOLNJJV3RSBHIEIEEDKWKQ`](https://stellar.expert/explorer/testnet/contract/CCUZ42UEOXWBR5OUOHF2Y6J522Z6DOG5NHDOLNJJV3RSBHIEIEEDKWKQ)
- Hub created: [`e76e0ee6949f8b9060ab51810b4019b109bcc0f612022513f2eae93c4f22bdfb`](https://stellar.expert/explorer/testnet/tx/e76e0ee6949f8b9060ab51810b4019b109bcc0f612022513f2eae93c4f22bdfb)

### The creator publishes two levels by clearing them, with 100 XLM on each

- First Lantern: [`CAJSAPF7XMCB63OYMXS767NWOWG6U3LYQMEHIIDXHYJRAOZFAX34WRWN`](https://stellar.expert/explorer/testnet/contract/CAJSAPF7XMCB63OYMXS767NWOWG6U3LYQMEHIIDXHYJRAOZFAX34WRWN)
- Published "First Lantern"; the contract replayed its creator's clear of 626 ticks (5.8M instructions, 0.4863 XLM fee): [`2b732cbc49c5b8a9bc949cd95d6e7d9f796817c5fdaa56e23a90ff4eddadf17d`](https://stellar.expert/explorer/testnet/tx/2b732cbc49c5b8a9bc949cd95d6e7d9f796817c5fdaa56e23a90ff4eddadf17d)
- Thorns in the Tea Rows: [`CCFM4KAMUWDXTDJMIL7CKE3UGABPCZU2GNV4FQIZNA4IF7XLF2234723`](https://stellar.expert/explorer/testnet/contract/CCFM4KAMUWDXTDJMIL7CKE3UGABPCZU2GNV4FQIZNA4IF7XLF2234723)
- Published "Thorns in the Tea Rows"; the contract replayed its creator's clear of 714 ticks (6.3M instructions, 0.4825 XLM fee): [`f56de100838ba89f0e667facc8bc6c732b45c5230d8a653b38d5c271ad6872e3`](https://stellar.expert/explorer/testnet/tx/f56de100838ba89f0e667facc8bc6c732b45c5230d8a653b38d5c271ad6872e3)
- A level its creator has not cleared cannot be published: refused in simulation with NotCleared, nothing to send.

### Ben hands in a copy of the creator's run

- Committed a hash of a run (0.8M instructions, 0.0006 XLM fee): [`0e621955680bd115e8ea94a675979350d3e98685b69914b34f22477dab6c7a17`](https://stellar.expert/explorer/testnet/tx/0e621955680bd115e8ea94a675979350d3e98685b69914b34f22477dab6c7a17)
- REJECTED a copy, committed after the original: failed with NotFaster (#13): [`2739adf17201ba548ab38c9ddf9f3ed624e8e4c2ee5279a985efb200fc2a5081`](https://stellar.expert/explorer/testnet/tx/2739adf17201ba548ab38c9ddf9f3ed624e8e4c2ee5279a985efb200fc2a5081)

### Cleo hands in a run that stops one input short of the goal

- Committed a hash of a run (0.8M instructions, 0.0006 XLM fee): [`ac66b780efea1ad88bb50eb5e2b886a954ea4f21df18311c56ac9f35fcd0101e`](https://stellar.expert/explorer/testnet/tx/ac66b780efea1ad88bb50eb5e2b886a954ea4f21df18311c56ac9f35fcd0101e)
- REJECTED a run that does not clear: failed with NotCleared (#5): [`57f311831f2c5c37b28094264ad1cd715ba70b3c7a1c098758a0a00b5a8886df`](https://stellar.expert/explorer/testnet/tx/57f311831f2c5c37b28094264ad1cd715ba70b3c7a1c098758a0a00b5a8886df)

### Ana really is faster: she commits, then reveals

- Committed a hash of a run (0.8M instructions, 0.0006 XLM fee): [`1428627667bcebf1dfa6f72cf89a99fff1495c3a3932211fcead521c886ee0c0`](https://stellar.expert/explorer/testnet/tx/1428627667bcebf1dfa6f72cf89a99fff1495c3a3932211fcead521c886ee0c0)
- Revealed; the contract replayed the run and moved the record (4.1M instructions, 0.0010 XLM fee): [`ce80f0ee95cdee09b0c17c3e7fd44483bef55f40260a5e941d78ff58ab7426ae`](https://stellar.expert/explorer/testnet/tx/ce80f0ee95cdee09b0c17c3e7fd44483bef55f40260a5e941d78ff58ab7426ae)
- The record went from 626 to 515 ticks (60 per second).

### Somebody proposes an engine with different gravity, and the gate refuses it

- Proposed the bad engine: [`c715c07c5558efefe456cfddce9f2d1acf48aa47f917a2864256d17fae94e9e0`](https://stellar.expert/explorer/testnet/tx/c715c07c5558efefe456cfddce9f2d1acf48aa47f917a2864256d17fae94e9e0)
- REJECTED activation of the bad engine: failed with EngineBreaksRecord (#18): [`31bec71ebbec67fab23ed2302bb6645613f6912021e76ba67874ba9f8ec9b880`](https://stellar.expert/explorer/testnet/tx/31bec71ebbec67fab23ed2302bb6645613f6912021e76ba67874ba9f8ec9b880)
- The gate replayed Ana's 515-tick record on it: the same buttons now give a run that has not reached the goal when they run out.

### An engine with the same behaviour is accepted, and every level moves in one transaction

- Proposed engine version 2: [`64917484a2a4c5aff5744d7d959254aa5ac5ae708a4ec3e6c4ea269c5e55d80a`](https://stellar.expert/explorer/testnet/tx/64917484a2a4c5aff5744d7d959254aa5ac5ae708a4ec3e6c4ea269c5e55d80a)
- ACCEPTED activation: 2 records replayed on the new engine, then all levels switched (8.7M instructions, 0.0009 XLM fee): [`1cc846f900b90a7f84dcb357b4e17e8b4fd6e81f1fe5e5f86a83b95e8aadb36f`](https://stellar.expert/explorer/testnet/tx/1cc846f900b90a7f84dcb357b4e17e8b4fd6e81f1fe5e5f86a83b95e8aadb36f)

### The deadlines have passed, and anyone can have the pots paid out

- Settled "First Lantern": 100 XLM paid to Ana, the record holder (1.2M instructions, 0.0011 XLM fee): [`45a244d0551c2564147380c90d3687dc6c2b373e70a90cfb6dc44d879dd924aa`](https://stellar.expert/explorer/testnet/tx/45a244d0551c2564147380c90d3687dc6c2b373e70a90cfb6dc44d879dd924aa)
- Settled "Thorns in the Tea Rows": 100 XLM paid back to the creator, whom nobody beat (1.2M instructions, 0.0011 XLM fee): [`c736674b33c711dd594f1e64b836a3ee456d66a6c6e02fcb714b030d39348086`](https://stellar.expert/explorer/testnet/tx/c736674b33c711dd594f1e64b836a3ee456d66a6c6e02fcb714b030d39348086)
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
