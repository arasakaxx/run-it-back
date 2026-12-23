# Evidence on Stellar testnet

Every line below was written by a script after it checked the claim on testnet;
run the scripts to get your own. The accounts are fresh and scripted, and the
runs come from `tools/solver.mjs`: this shows that the contracts work, not that
people have used them. Testnet is reset from time to time, and then these links
stop working.

## The whole story on a hub of its own

<!-- begin demo -->
Written by `node scripts/demo-live.mjs --save` on 2026-12-23.

### Fresh accounts, contracts uploaded, hub created

- Hub: [`CB642DIMQEUGKKTZ6PXFDOS6MDTFGETJRYETCVLZETH6AV4GV22VV4PK`](https://stellar.expert/explorer/testnet/contract/CB642DIMQEUGKKTZ6PXFDOS6MDTFGETJRYETCVLZETH6AV4GV22VV4PK)
- Hub created: [`e505cbeb76b676824ed6d99d019b191164e463f1c5b88aecf65fc28d64027068`](https://stellar.expert/explorer/testnet/tx/e505cbeb76b676824ed6d99d019b191164e463f1c5b88aecf65fc28d64027068)

### Four levels published, each with a pot of 100 XLM

- First Steps: [`CABEWIY6OLIGXO5IXPK6XKVBWSBSJN7RFVQJYZNLJVKPJUKS5OE4YVOV`](https://stellar.expert/explorer/testnet/contract/CABEWIY6OLIGXO5IXPK6XKVBWSBSJN7RFVQJYZNLJVKPJUKS5OE4YVOV)
- Published "First Steps"; the contract replayed its creator's clear (3.4M instructions): [`fd6e16b14b43245c5756ffc53929b36058cfa0289cdf3abd1db45d53b47817ba`](https://stellar.expert/explorer/testnet/tx/fd6e16b14b43245c5756ffc53929b36058cfa0289cdf3abd1db45d53b47817ba)
- Star Hop: [`CDRKVTERDZB2YQBHOVDQNISSEL3MW6SCL7UBZQDZ3PXWYYSP5TB3EJZF`](https://stellar.expert/explorer/testnet/contract/CDRKVTERDZB2YQBHOVDQNISSEL3MW6SCL7UBZQDZ3PXWYYSP5TB3EJZF)
- Published "Star Hop"; the contract replayed its creator's clear (3.8M instructions): [`4ee8eac105c028f66eb20b7f455c6a590d8d5125a936a1cefda993eb25c09f8c`](https://stellar.expert/explorer/testnet/tx/4ee8eac105c028f66eb20b7f455c6a590d8d5125a936a1cefda993eb25c09f8c)
- Saw Alley: [`CDYH5E4K4NPMHB2362GVLNLS4B2B4KYYVRA7K4GZ73UG5OSZXRA5GNWJ`](https://stellar.expert/explorer/testnet/contract/CDYH5E4K4NPMHB2362GVLNLS4B2B4KYYVRA7K4GZ73UG5OSZXRA5GNWJ)
- Published "Saw Alley"; the contract replayed its creator's clear (3.8M instructions): [`adf4cf6377a43f7b81a23ddbd9d73cdffd3bf967fe103dd557907aafdba9b638`](https://stellar.expert/explorer/testnet/tx/adf4cf6377a43f7b81a23ddbd9d73cdffd3bf967fe103dd557907aafdba9b638)
- Spring Shaft: [`CAOTUOD4WOQJYYP3TZJ2RAFWV5UBPQ6Z4RD3MIY7YLDMDA3IU4VAK72H`](https://stellar.expert/explorer/testnet/contract/CAOTUOD4WOQJYYP3TZJ2RAFWV5UBPQ6Z4RD3MIY7YLDMDA3IU4VAK72H)
- Published "Spring Shaft"; the contract replayed its creator's clear (3.9M instructions): [`acff868e014c370bd766844119db356c20621a1973eb6f0fa641c080c34ed1e4`](https://stellar.expert/explorer/testnet/tx/acff868e014c370bd766844119db356c20621a1973eb6f0fa641c080c34ed1e4)
- The hub holds 400 XLM.

### A level nobody has cleared cannot be published

- create_level was refused in simulation: NotCleared.

### Ana beats the creator: commit, then reveal

- Committed a hash of a run: [`27b3d18822d4446cf0c64c02b1258f0e36fa47faa87454d7024e7c180bc0c9de`](https://stellar.expert/explorer/testnet/tx/27b3d18822d4446cf0c64c02b1258f0e36fa47faa87454d7024e7c180bc0c9de)
- Revealed; the contract replayed the run and moved the record (2.4M instructions): [`030f432884c5c121ac9696403a45bcac709fb60bd343b68deb3a9e23749db203`](https://stellar.expert/explorer/testnet/tx/030f432884c5c121ac9696403a45bcac709fb60bd343b68deb3a9e23749db203)
- Ana holds the record: 198 ticks, creator's time was 228.

### Ben copies Ana's published run, then forges one

- Committed a hash of a run: [`5adaa8ab396371ac2d9439ed424bd2bb3c435ad50e3675474c2cf3991c7618b5`](https://stellar.expert/explorer/testnet/tx/5adaa8ab396371ac2d9439ed424bd2bb3c435ad50e3675474c2cf3991c7618b5)
- REJECTED a copy of Ana's run, committed later: failed with NotFaster (#13): [`2beb6466fd70f257e36b00300705622817c8f8af85cc3a2294bbeee84d73f7b9`](https://stellar.expert/explorer/testnet/tx/2beb6466fd70f257e36b00300705622817c8f8af85cc3a2294bbeee84d73f7b9)
- Committed a hash of a run: [`cac6b1ef50b7c1597b0897ea5a35162b1e15a346079dfc5ee4d12a54d3fb2a44`](https://stellar.expert/explorer/testnet/tx/cac6b1ef50b7c1597b0897ea5a35162b1e15a346079dfc5ee4d12a54d3fb2a44)
- REJECTED a run that stops short of the goal: failed with NotCleared (#5): [`362cd2b89d72f112923557048c70d10a8cf1536d02c12594ecf287668a187510`](https://stellar.expert/explorer/testnet/tx/362cd2b89d72f112923557048c70d10a8cf1536d02c12594ecf287668a187510)

### An engine with different physics is proposed, and the gate refuses it

- Proposed the bad engine: [`ebc6b3692035b4ef78a07873bbd004bcf883f113ddbbea6793776df52cef312c`](https://stellar.expert/explorer/testnet/tx/ebc6b3692035b4ef78a07873bbd004bcf883f113ddbbea6793776df52cef312c)
- REJECTED activation of the bad engine: failed with EngineBreaksRecord (#18): [`54ebab47c889f13bea4fc171b3b8434258f207444ba0a943e8aed65be8f5260f`](https://stellar.expert/explorer/testnet/tx/54ebab47c889f13bea4fc171b3b8434258f207444ba0a943e8aed65be8f5260f)
- All 4 levels answer engine_version = 1.

### An engine with identical behaviour is accepted: one transaction, every level

- Proposed engine version 2: [`c620a696af3a573e1dd157d78e1345a7a95335c23c31197e0ed7233c8bb49398`](https://stellar.expert/explorer/testnet/tx/c620a696af3a573e1dd157d78e1345a7a95335c23c31197e0ed7233c8bb49398)
- ACCEPTED activation: four records replayed on the new engine, then all levels switched (9.6M instructions): [`f76928ba3fd0acca36653b9b9b7d31a26b532db09e214e9d4940283e69bdf581`](https://stellar.expert/explorer/testnet/tx/f76928ba3fd0acca36653b9b9b7d31a26b532db09e214e9d4940283e69bdf581)
- All 4 levels answer engine_version = 2.
- Every standing record still verifies, and the hub still holds 400 XLM.

### After the deadline anyone can settle

- Waiting for ledger 6396938.
- Settled "First Steps": 100 XLM paid to Ana, the record holder (1.2M instructions): [`50e877e4b943836377e8b9e38c13236a36f5d095df7030510fa1dc4d1a59f832`](https://stellar.expert/explorer/testnet/tx/50e877e4b943836377e8b9e38c13236a36f5d095df7030510fa1dc4d1a59f832)
- Settled "Star Hop": 100 XLM paid to the creator, whom nobody beat (1.2M instructions): [`29f4abaef2ef6a23915df7451370e03b03dd0f248cbd97727c1f69861fdc1e65`](https://stellar.expert/explorer/testnet/tx/29f4abaef2ef6a23915df7451370e03b03dd0f248cbd97727c1f69861fdc1e65)
- settle was refused in simulation: AlreadySettled.
<!-- end demo -->

## The standing deployment

<!-- begin deployment -->
Written by `node scripts/deploy.mjs` on 2026-12-23.

- Hub: [`CASSTMUDOY26NUXZF6IZGKL5YC4IYCAEHIN66CVUQDEEV6ZCS7GLEGZE`](https://stellar.expert/explorer/testnet/contract/CASSTMUDOY26NUXZF6IZGKL5YC4IYCAEHIN66CVUQDEEV6ZCS7GLEGZE), created in [`e4792ef379016a4f118f1c1e3c9680037f9c1e6afde851ee07871764aa18d4eb`](https://stellar.expert/explorer/testnet/tx/e4792ef379016a4f118f1c1e3c9680037f9c1e6afde851ee07871764aa18d4eb)
- First Steps: [`CA7WZLYVUU7JSGQ6W2GM5KHVVA3S2Z3M4CMXOOCEL2FWICAL2N4NEXOV`](https://stellar.expert/explorer/testnet/contract/CA7WZLYVUU7JSGQ6W2GM5KHVVA3S2Z3M4CMXOOCEL2FWICAL2N4NEXOV), published in [`8655703a0de7a115efc5e686e2154874bde8b5b3ecdcc8978ddf68cfce7ff876`](https://stellar.expert/explorer/testnet/tx/8655703a0de7a115efc5e686e2154874bde8b5b3ecdcc8978ddf68cfce7ff876)
- Star Hop: [`CDRAMTIWII3OSQYXYZLMVF2POFHLEEIUFZ25EPRRAYSG6JMXDQ7QFQSN`](https://stellar.expert/explorer/testnet/contract/CDRAMTIWII3OSQYXYZLMVF2POFHLEEIUFZ25EPRRAYSG6JMXDQ7QFQSN), published in [`341efd9f0a53a893edeb7257d1e651631bdc413d12fdcd4235fe7a7ac07e96a5`](https://stellar.expert/explorer/testnet/tx/341efd9f0a53a893edeb7257d1e651631bdc413d12fdcd4235fe7a7ac07e96a5)
- Saw Alley: [`CCYJ7MC7PCVWQGHGN7PBYGMH5BIOVOCCUROYCV66DU4Q5UOVX67D7BYC`](https://stellar.expert/explorer/testnet/contract/CCYJ7MC7PCVWQGHGN7PBYGMH5BIOVOCCUROYCV66DU4Q5UOVX67D7BYC), published in [`f846b5d149da13490d6b91320eb5e7752ba744714a7ede4a04f21de053b3773e`](https://stellar.expert/explorer/testnet/tx/f846b5d149da13490d6b91320eb5e7752ba744714a7ede4a04f21de053b3773e)
- Spring Shaft: [`CADKQJZYP4KJJMUB3VYQB7Y2ZALRMMEG5CPS2Y7IB6G2EKPDATKDBX4L`](https://stellar.expert/explorer/testnet/contract/CADKQJZYP4KJJMUB3VYQB7Y2ZALRMMEG5CPS2Y7IB6G2EKPDATKDBX4L), published in [`13e20192e825fbb3dac45a6852210849191b4c86f8efc15e1839475659f27b79`](https://stellar.expert/explorer/testnet/tx/13e20192e825fbb3dac45a6852210849191b4c86f8efc15e1839475659f27b79)
- Overhang: [`CB6WKFWSHUVSXXYKG4RL3CD27FCJUI4KODN77BDSHQK3LIG7WYSWJMUK`](https://stellar.expert/explorer/testnet/contract/CB6WKFWSHUVSXXYKG4RL3CD27FCJUI4KODN77BDSHQK3LIG7WYSWJMUK), published in [`6e004b73d228b3bdfc760f026f34ab450cc8dca6dc16071ec53ff9ac1c540a5e`](https://stellar.expert/explorer/testnet/tx/6e004b73d228b3bdfc760f026f34ab450cc8dca6dc16071ec53ff9ac1c540a5e)
<!-- end deployment -->

## The same engine everywhere

<!-- begin parity -->
Written by `node scripts/parity.mjs --testnet` on 2026-12-23.

- Native Rust and Wasm in Node agree on 1007 cases.
- The deployed contract agrees on 37 of them, simulated by the RPC server.
- Transaction: First Steps, 198 ticks, 1.44M instructions charged: [`0450ab4349a88dbdc1ef50ceb8ef8f729da15f155988f098b1b121386962a30e`](https://stellar.expert/explorer/testnet/tx/0450ab4349a88dbdc1ef50ceb8ef8f729da15f155988f098b1b121386962a30e)
- Transaction: Star Hop, 262 ticks, 1.79M instructions charged: [`0f7f0ca0997f9916dd590d692fc57b5f456741e59af26bb951b19d604605becb`](https://stellar.expert/explorer/testnet/tx/0f7f0ca0997f9916dd590d692fc57b5f456741e59af26bb951b19d604605becb)
- Transaction: heaviest 3600, 3600 ticks, 30.65M instructions charged: [`7cf8d02c8c7fa055fbd7bfd4d3a6ce4cf62464887215131f47bc40d8632d413b`](https://stellar.expert/explorer/testnet/tx/7cf8d02c8c7fa055fbd7bfd4d3a6ce4cf62464887215131f47bc40d8632d413b)
<!-- end parity -->
