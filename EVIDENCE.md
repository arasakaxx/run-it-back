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

- Hub: [`CAWODZHNSORX2J4KVYCG6ZAMMFSRTWBXNY44QVULRE5SEVUZYYEXFCRV`](https://stellar.expert/explorer/testnet/contract/CAWODZHNSORX2J4KVYCG6ZAMMFSRTWBXNY44QVULRE5SEVUZYYEXFCRV)
- Hub created: [`6df712b7af78dd8eb8e5084d20dafa53441df64ba45a5784e4366b7a404f163d`](https://stellar.expert/explorer/testnet/tx/6df712b7af78dd8eb8e5084d20dafa53441df64ba45a5784e4366b7a404f163d)

### Four levels published, each with a pot of 100 XLM

- First Steps: [`CBQTZ4QB42XDLQ5BFGG6LY4PI7MBOZMPK4QCDJDZ2TSLBMZ3WD26LUBH`](https://stellar.expert/explorer/testnet/contract/CBQTZ4QB42XDLQ5BFGG6LY4PI7MBOZMPK4QCDJDZ2TSLBMZ3WD26LUBH)
- Published "First Steps"; the contract replayed its creator's clear (3.5M instructions, 0.1893 XLM fee): [`53303645c5f94f420f695cb5d4fca994800eb0aaeab7517f50028a9927a91835`](https://stellar.expert/explorer/testnet/tx/53303645c5f94f420f695cb5d4fca994800eb0aaeab7517f50028a9927a91835)
- Star Hop: [`CA4J2MN4J3G4L5FYSD3YKRWLBUO6O3FI6SP45NR3TR3Q4YI2GYFG7JDW`](https://stellar.expert/explorer/testnet/contract/CA4J2MN4J3G4L5FYSD3YKRWLBUO6O3FI6SP45NR3TR3Q4YI2GYFG7JDW)
- Published "Star Hop"; the contract replayed its creator's clear (4.0M instructions, 0.1771 XLM fee): [`e272305e249940cc7a1d247d41e7c4859b34dc439469e6618710e2cf011b942f`](https://stellar.expert/explorer/testnet/tx/e272305e249940cc7a1d247d41e7c4859b34dc439469e6618710e2cf011b942f)
- Saw Alley: [`CDAD7MVZPAVBQQ5OHRSSCC56LA5JNSAZM7YLYNNTYSXWDXMECKZABNI7`](https://stellar.expert/explorer/testnet/contract/CDAD7MVZPAVBQQ5OHRSSCC56LA5JNSAZM7YLYNNTYSXWDXMECKZABNI7)
- Published "Saw Alley"; the contract replayed its creator's clear (3.8M instructions, 0.1623 XLM fee): [`2e640d0e4778cd731b81dcf669ae7bde369ea09cb86ceb729e752278e365caec`](https://stellar.expert/explorer/testnet/tx/2e640d0e4778cd731b81dcf669ae7bde369ea09cb86ceb729e752278e365caec)
- Spring Shaft: [`CCQKFK64N6LVUO3DSGQBCXW3I44V6RM2GEW3PVKDEOCFBVTDB7BMI4IK`](https://stellar.expert/explorer/testnet/contract/CCQKFK64N6LVUO3DSGQBCXW3I44V6RM2GEW3PVKDEOCFBVTDB7BMI4IK)
- Published "Spring Shaft"; the contract replayed its creator's clear (4.1M instructions, 0.1641 XLM fee): [`c60dda8202c4575427573a31daab017f5f1523aa7bd6cb9f9031880ccb87ab89`](https://stellar.expert/explorer/testnet/tx/c60dda8202c4575427573a31daab017f5f1523aa7bd6cb9f9031880ccb87ab89)
- The hub holds 400 XLM.

### A level nobody has cleared cannot be published

- create_level was refused in simulation: NotCleared.

### Ana beats the creator: commit, then reveal

- Committed a hash of a run (0.8M instructions, 0.0006 XLM fee): [`e110e10b43c4e4e0669ecd72c22a3e4b84a146cb673ad54cc44cb4afd066d364`](https://stellar.expert/explorer/testnet/tx/e110e10b43c4e4e0669ecd72c22a3e4b84a146cb673ad54cc44cb4afd066d364)
- Revealed; the contract replayed the run and moved the record (2.5M instructions, 0.0009 XLM fee): [`3ae72c130b2969a89e2aee0a631c9861590f3e600f7040176ba1dc981ae0c0c7`](https://stellar.expert/explorer/testnet/tx/3ae72c130b2969a89e2aee0a631c9861590f3e600f7040176ba1dc981ae0c0c7)
- Ana holds the record: 200 ticks, creator's time was 230.

### Ben copies Ana's published run, then forges one

- Committed a hash of a run (0.8M instructions, 0.0006 XLM fee): [`3ad92cdb72f715c07c98b1bf71f09a7cf8081cfb391f6e30002d89ab7170dc3e`](https://stellar.expert/explorer/testnet/tx/3ad92cdb72f715c07c98b1bf71f09a7cf8081cfb391f6e30002d89ab7170dc3e)
- REJECTED a copy of Ana's run, committed later: failed with NotFaster (#13): [`9f8ed5d5cadeae585c096762c5a1d1b7141157e1ffb00edd8c819c9685ee0b99`](https://stellar.expert/explorer/testnet/tx/9f8ed5d5cadeae585c096762c5a1d1b7141157e1ffb00edd8c819c9685ee0b99)
- Committed a hash of a run (0.8M instructions, 0.0005 XLM fee): [`45625e472f1a1e4efce904564ec77c50647252ad4798f4f35f43246cac4ac134`](https://stellar.expert/explorer/testnet/tx/45625e472f1a1e4efce904564ec77c50647252ad4798f4f35f43246cac4ac134)
- REJECTED a run that stops short of the goal: failed with NotCleared (#5): [`149c1c2096574a5498aa74208844fe887558f8a9764e54103dc5830ec2a5a0bd`](https://stellar.expert/explorer/testnet/tx/149c1c2096574a5498aa74208844fe887558f8a9764e54103dc5830ec2a5a0bd)

### An engine with different physics is proposed, and the gate refuses it

- Proposed the bad engine: [`97329ee3b0b53d8b74694e6b5aef3c3ac7a3e7c28203aa941c13a55fce36dda2`](https://stellar.expert/explorer/testnet/tx/97329ee3b0b53d8b74694e6b5aef3c3ac7a3e7c28203aa941c13a55fce36dda2)
- REJECTED activation of the bad engine: failed with EngineBreaksRecord (#18): [`339ac73ebc7c0543f52e67dbcf4f2446f50992af1dd4a680f6696da14122f55a`](https://stellar.expert/explorer/testnet/tx/339ac73ebc7c0543f52e67dbcf4f2446f50992af1dd4a680f6696da14122f55a)
- All 4 levels answer engine_version = 1.

### An engine with identical behaviour is accepted: one transaction, every level

- Proposed engine version 2: [`b5041572aea5326fdfd1d44c0d869b258583ea11366cd9bc342c5569e533333f`](https://stellar.expert/explorer/testnet/tx/b5041572aea5326fdfd1d44c0d869b258583ea11366cd9bc342c5569e533333f)
- ACCEPTED activation: four records replayed on the new engine, then all levels switched (9.9M instructions, 0.0010 XLM fee): [`fc99d25e3dcba30465105b56452199945545b7560c46cae3efb6ea193f4efbef`](https://stellar.expert/explorer/testnet/tx/fc99d25e3dcba30465105b56452199945545b7560c46cae3efb6ea193f4efbef)
- All 4 levels answer engine_version = 2.
- Every standing record still verifies, and the hub still holds 400 XLM.

### After the deadline anyone can settle

- Waiting for ledger 6397532.
- Settled "First Steps": 100 XLM paid to Ana, the record holder (1.2M instructions, 0.0011 XLM fee): [`d2521b05b4c9838e81b3b1d1f3351c36b5e3fd50a4166dbe5a9279cc70331a08`](https://stellar.expert/explorer/testnet/tx/d2521b05b4c9838e81b3b1d1f3351c36b5e3fd50a4166dbe5a9279cc70331a08)
- Settled "Star Hop": 100 XLM paid to the creator, whom nobody beat (1.2M instructions, 0.0011 XLM fee): [`d70a37f0c9584f49bcb2f614e30106a2e8638cbc83c719d99445a7874cf6e63d`](https://stellar.expert/explorer/testnet/tx/d70a37f0c9584f49bcb2f614e30106a2e8638cbc83c719d99445a7874cf6e63d)
- settle was refused in simulation: AlreadySettled.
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
Written by `node scripts/deploy.mjs` on 2026-12-23.

- Hub: [`CAL2JZO53K2A63B3ZXRJJOK3T5BA6ISQXA23BJ5A6AEWAU52QWQIHIG6`](https://stellar.expert/explorer/testnet/contract/CAL2JZO53K2A63B3ZXRJJOK3T5BA6ISQXA23BJ5A6AEWAU52QWQIHIG6), created in [`8b008718b2ef17f5d7ad7cc697fb1bc063e61caee944c3913465721314fddeb4`](https://stellar.expert/explorer/testnet/tx/8b008718b2ef17f5d7ad7cc697fb1bc063e61caee944c3913465721314fddeb4)
- First Steps: [`CDNYSZVKRTHZTZO4DZXNYAH4OS52QZGGLTA37ODUXDKAO2UMWBSFNVGH`](https://stellar.expert/explorer/testnet/contract/CDNYSZVKRTHZTZO4DZXNYAH4OS52QZGGLTA37ODUXDKAO2UMWBSFNVGH), published in [`4303f9309fca9b80cef19783ce8738ad522f7cabf61ab92bdcca4aa74e9eb302`](https://stellar.expert/explorer/testnet/tx/4303f9309fca9b80cef19783ce8738ad522f7cabf61ab92bdcca4aa74e9eb302)
- Star Hop: [`CAK7TRJ67GBFJ23PRZMLXFQSTBK6KCCABZWTDO6WOLMFM6XES3JEXKSL`](https://stellar.expert/explorer/testnet/contract/CAK7TRJ67GBFJ23PRZMLXFQSTBK6KCCABZWTDO6WOLMFM6XES3JEXKSL), published in [`898315bfee3eee40e75ebecd142fe52a33754ecc355abc79598cc2accefb5afb`](https://stellar.expert/explorer/testnet/tx/898315bfee3eee40e75ebecd142fe52a33754ecc355abc79598cc2accefb5afb)
- Saw Alley: [`CBRT7PLIWRAEYMEGGJX3I2JGADGFQCCK4M7HH5U226K5Y22APC2OUMZY`](https://stellar.expert/explorer/testnet/contract/CBRT7PLIWRAEYMEGGJX3I2JGADGFQCCK4M7HH5U226K5Y22APC2OUMZY), published in [`908f300ec2fb344682ecbd066c2fcb1e09880556ae323e5aa50be9bccc4d052d`](https://stellar.expert/explorer/testnet/tx/908f300ec2fb344682ecbd066c2fcb1e09880556ae323e5aa50be9bccc4d052d)
- Spring Shaft: [`CCPKL2H3H4HC4N3XRPWRP34WGBZXP6FDCRYCJGCTAGYEUXOK5M6HQP4H`](https://stellar.expert/explorer/testnet/contract/CCPKL2H3H4HC4N3XRPWRP34WGBZXP6FDCRYCJGCTAGYEUXOK5M6HQP4H), published in [`26df12713d4a823c7c11537a76d404e53447c1739fbdae71bff2d3f96147c1d8`](https://stellar.expert/explorer/testnet/tx/26df12713d4a823c7c11537a76d404e53447c1739fbdae71bff2d3f96147c1d8)
- Overhang: [`CBPN6YWNP3VT6PFKTV5R32NOD5TB35LB6UJTGVMXGD6XU2ZD2YF5ZIWF`](https://stellar.expert/explorer/testnet/contract/CBPN6YWNP3VT6PFKTV5R32NOD5TB35LB6UJTGVMXGD6XU2ZD2YF5ZIWF), published in [`680f7f5f98ea9ae2893a9c9561e87dace7a0ada9918f76b63d06cbc069fdb424`](https://stellar.expert/explorer/testnet/tx/680f7f5f98ea9ae2893a9c9561e87dace7a0ada9918f76b63d06cbc069fdb424)
<!-- end deployment -->

## The same engine everywhere

<!-- begin parity -->
Written by `node scripts/parity.mjs --testnet` on 2026-12-23.

- Native Rust and Wasm in Node agree on 1008 cases.
- The deployed contract agrees on 38 of them, simulated by the RPC server.
- Transaction: First Steps, 200 ticks, 1.42M instructions charged: [`93c671e64ec3405af9fd919e85f65cba788df73460ef3a25da1bbdc3a03058bd`](https://stellar.expert/explorer/testnet/tx/93c671e64ec3405af9fd919e85f65cba788df73460ef3a25da1bbdc3a03058bd)
- Transaction: Star Hop, 257 ticks, 1.76M instructions charged: [`e36dc6d758c49bd29f05d71ff9ca31312afaaf1c9bebf2d53c70063bb96c6498`](https://stellar.expert/explorer/testnet/tx/e36dc6d758c49bd29f05d71ff9ca31312afaaf1c9bebf2d53c70063bb96c6498)
- Transaction: heaviest 3600, 3600 ticks, 30.65M instructions charged: [`ef1da9e02e6f84cf07e60ae58fe7515565c7009c2ea40ee5ef9b2082a9e78292`](https://stellar.expert/explorer/testnet/tx/ef1da9e02e6f84cf07e60ae58fe7515565c7009c2ea40ee5ef9b2082a9e78292)
<!-- end parity -->
