# Evidence on Stellar testnet

Every line below was written by a script after it checked the claim on testnet;
run the scripts to get your own. The accounts are fresh and scripted, and the
runs come from `tools/solver.mjs`: this shows that the contracts work, not that
people have used them. Testnet is reset from time to time, and then these links
stop working.

## The whole story on a hub of its own

<!-- begin demo -->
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
