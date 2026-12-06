/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/range_market.json`.
 */
export type RangeMarket = {
  "address": "gEgEM3qtxqLHeMXhDwF1ZRGn64gEDG4na2c3mwX4wHr",
  "metadata": {
    "name": "rangeMarket",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Pick-any-range distribution market"
  },
  "instructions": [
    {
      "name": "claim",
      "docs": [
        "Pay out a settled position and close it (rent back to the owner)."
      ],
      "discriminator": [
        62,
        198,
        214,
        193,
        213,
        159,
        108,
        210
      ],
      "accounts": [
        {
          "name": "owner",
          "docs": [
            "Receives the payout and the position's rent."
          ],
          "writable": true,
          "signer": true,
          "relations": [
            "position"
          ]
        },
        {
          "name": "market",
          "relations": [
            "position"
          ]
        },
        {
          "name": "position",
          "docs": [
            "Closed on claim, so a position can only be claimed once."
          ],
          "writable": true
        },
        {
          "name": "collateralMint",
          "relations": [
            "market"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "market"
          ]
        },
        {
          "name": "ownerToken",
          "writable": true
        },
        {
          "name": "tokenProgram"
        }
      ],
      "args": []
    },
    {
      "name": "createMarket",
      "docs": [
        "Open a market: fund the pool with `b` tokens and set the starting curve.",
        "Permissionless: anyone can create a market with their own backing."
      ],
      "discriminator": [
        103,
        226,
        97,
        235,
        200,
        188,
        251,
        254
      ],
      "accounts": [
        {
          "name": "creator",
          "writable": true,
          "signer": true
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "creator"
              },
              {
                "kind": "arg",
                "path": "params.marketId"
              }
            ]
          }
        },
        {
          "name": "collateralMint"
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "creatorToken",
          "writable": true
        },
        {
          "name": "tokenProgram"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": {
              "name": "createMarketParams"
            }
          }
        }
      ]
    },
    {
      "name": "settle",
      "docs": [
        "Permissionless: settle an expired market with the Pyth price at expiry.",
        "Pair with Pyth's post-update instruction in the same transaction."
      ],
      "discriminator": [
        175,
        42,
        185,
        87,
        144,
        131,
        102,
        212
      ],
      "accounts": [
        {
          "name": "market",
          "writable": true
        },
        {
          "name": "priceUpdate",
          "docs": [
            "Owner (Pyth Receiver) and discriminator are checked by `Account`;",
            "verification level and feed id by `pyth::verified_price`."
          ]
        }
      ],
      "args": []
    },
    {
      "name": "trade",
      "docs": [
        "Move the market curve to (new_mu, new_sigma) and open a position."
      ],
      "discriminator": [
        178,
        144,
        26,
        216,
        241,
        187,
        206,
        130
      ],
      "accounts": [
        {
          "name": "trader",
          "writable": true,
          "signer": true
        },
        {
          "name": "market",
          "writable": true
        },
        {
          "name": "position",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  115,
                  105,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "trader"
              },
              {
                "kind": "arg",
                "path": "params.nonce"
              }
            ]
          }
        },
        {
          "name": "collateralMint",
          "relations": [
            "market"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "market"
          ]
        },
        {
          "name": "traderToken",
          "writable": true
        },
        {
          "name": "tokenProgram"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": {
              "name": "tradeParams"
            }
          }
        }
      ]
    },
    {
      "name": "withdrawBacking",
      "docs": [
        "Creator takes back what is left of the pool after settlement."
      ],
      "discriminator": [
        42,
        74,
        28,
        146,
        165,
        192,
        91,
        72
      ],
      "accounts": [
        {
          "name": "creator",
          "writable": true,
          "signer": true,
          "relations": [
            "market"
          ]
        },
        {
          "name": "market",
          "writable": true
        },
        {
          "name": "collateralMint",
          "relations": [
            "market"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "market"
          ]
        },
        {
          "name": "creatorToken",
          "writable": true
        },
        {
          "name": "tokenProgram"
        }
      ],
      "args": []
    }
  ],
  "accounts": [
    {
      "name": "market",
      "discriminator": [
        219,
        190,
        213,
        55,
        0,
        227,
        198,
        154
      ]
    },
    {
      "name": "position",
      "discriminator": [
        170,
        188,
        143,
        228,
        122,
        64,
        247,
        208
      ]
    }
  ],
  "events": [
    {
      "name": "backingWithdrawn",
      "discriminator": [
        215,
        151,
        196,
        238,
        146,
        56,
        107,
        136
      ]
    },
    {
      "name": "claimed",
      "discriminator": [
        217,
        192,
        123,
        72,
        108,
        150,
        248,
        33
      ]
    },
    {
      "name": "settled",
      "discriminator": [
        232,
        210,
        40,
        17,
        142,
        124,
        145,
        238
      ]
    },
    {
      "name": "traded",
      "discriminator": [
        225,
        202,
        73,
        175,
        147,
        43,
        160,
        150
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "invalidScale",
      "msg": "k and b must be positive"
    },
    {
      "code": 6001,
      "name": "unsupportedDecimals",
      "msg": "Collateral mint must have at most 12 decimals"
    },
    {
      "code": 6002,
      "name": "sigmaBelowFloor",
      "msg": "sigma is below the solvency floor k^2 / (b^2 sqrt(pi))"
    },
    {
      "code": 6003,
      "name": "invalidExpiry",
      "msg": "Expiry must be in the future"
    },
    {
      "code": 6004,
      "name": "marketClosed",
      "msg": "Market is not open"
    },
    {
      "code": 6005,
      "name": "marketExpired",
      "msg": "Market has expired"
    },
    {
      "code": 6006,
      "name": "noOpTrade",
      "msg": "New curve equals the current curve"
    },
    {
      "code": 6007,
      "name": "slippageExceeded",
      "msg": "Required collateral exceeds max_collateral"
    },
    {
      "code": 6008,
      "name": "amountOverflow",
      "msg": "Token amount does not fit in u64"
    },
    {
      "code": 6009,
      "name": "notExpired",
      "msg": "Market has not expired yet"
    },
    {
      "code": 6010,
      "name": "alreadySettled",
      "msg": "Market is already settled"
    },
    {
      "code": 6011,
      "name": "notSettled",
      "msg": "Market is not settled yet"
    },
    {
      "code": 6012,
      "name": "insufficientVerification",
      "msg": "Price update has too few guardian signatures"
    },
    {
      "code": 6013,
      "name": "wrongFeed",
      "msg": "Price update is for a different feed"
    },
    {
      "code": 6014,
      "name": "priceNotAtExpiry",
      "msg": "Price update does not cover the expiry time"
    },
    {
      "code": 6015,
      "name": "invalidPrice",
      "msg": "Price must be positive"
    },
    {
      "code": 6016,
      "name": "alreadyWithdrawn",
      "msg": "Backing already withdrawn"
    }
  ],
  "types": [
    {
      "name": "backingWithdrawn",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "claimed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "position",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "createMarketParams",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "marketId",
            "docs": [
              "Creator-chosen id; lets one creator run many markets."
            ],
            "type": "u64"
          },
          {
            "name": "k",
            "docs": [
              "Raw Fp values (value * 2^40)."
            ],
            "type": "i128"
          },
          {
            "name": "b",
            "type": "i128"
          },
          {
            "name": "mu",
            "type": "i128"
          },
          {
            "name": "sigma",
            "type": "i128"
          },
          {
            "name": "expiryTs",
            "type": "i64"
          },
          {
            "name": "pythFeedId",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          }
        ]
      }
    },
    {
      "name": "market",
      "docs": [
        "One market. Fields typed `i128` are raw `dm_math::Fp` values: value = raw / 2^40.",
        "",
        "Vault accounting (so settlement is always solvent):",
        "vault = backing + sum of trader collateral",
        "trader i is owed  collateral_i + g_i(x*) - f_i(x*)  (>= 0)",
        "those sum to      sum(collateral) + f_last(x*) - f_first(x*)   (telescoping)",
        "creator keeps     backing - f_last(x*) + f_first(x*)  >= 0",
        "because every curve's peak <= b (the sigma floor) and f_first >= 0."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "creator",
            "type": "pubkey"
          },
          {
            "name": "marketId",
            "type": "u64"
          },
          {
            "name": "collateralMint",
            "type": "pubkey"
          },
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "decimals",
            "type": "u8"
          },
          {
            "name": "pythFeedId",
            "docs": [
              "Pyth price feed this market settles against (used from Dec 5)."
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "expiryTs",
            "type": "i64"
          },
          {
            "name": "k",
            "docs": [
              "L2 norm of every curve."
            ],
            "type": "i128"
          },
          {
            "name": "b",
            "docs": [
              "Pool backing in whole tokens."
            ],
            "type": "i128"
          },
          {
            "name": "minSigma",
            "docs": [
              "Solvency floor k^2 / (b^2 sqrt(pi)), computed once at creation."
            ],
            "type": "i128"
          },
          {
            "name": "initialMu",
            "docs": [
              "Curve the market starts from (needed for the creator's settlement share)."
            ],
            "type": "i128"
          },
          {
            "name": "initialSigma",
            "type": "i128"
          },
          {
            "name": "mu",
            "docs": [
              "Current market curve."
            ],
            "type": "i128"
          },
          {
            "name": "sigma",
            "type": "i128"
          },
          {
            "name": "tradeCount",
            "type": "u64"
          },
          {
            "name": "status",
            "type": {
              "defined": {
                "name": "marketStatus"
              }
            }
          },
          {
            "name": "outcome",
            "docs": [
              "Settlement price x* (raw Fp), set by settle."
            ],
            "type": "i128"
          },
          {
            "name": "creatorWithdrawn",
            "type": "bool"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "vaultBump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "marketStatus",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "open"
          },
          {
            "name": "settled"
          }
        ]
      }
    },
    {
      "name": "position",
      "docs": [
        "One trade, closed when claimed. The payout at settlement is collateral + g(x*) - f(x*),",
        "where f = (old_mu, old_sigma) and g = (new_mu, new_sigma)."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "nonce",
            "docs": [
              "Client-chosen nonce in the PDA seeds, so one trader can hold many positions",
              "and trades from different users never collide."
            ],
            "type": "u64"
          },
          {
            "name": "oldMu",
            "type": "i128"
          },
          {
            "name": "oldSigma",
            "type": "i128"
          },
          {
            "name": "newMu",
            "type": "i128"
          },
          {
            "name": "newSigma",
            "type": "i128"
          },
          {
            "name": "collateral",
            "docs": [
              "Collateral posted, in token base units."
            ],
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "priceFeedMessage",
      "repr": {
        "kind": "c"
      },
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feedId",
            "docs": [
              "`FeedId` but avoid the type alias because of compatibility issues with Anchor's `idl-build` feature."
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "price",
            "type": "i64"
          },
          {
            "name": "conf",
            "type": "u64"
          },
          {
            "name": "exponent",
            "type": "i32"
          },
          {
            "name": "publishTime",
            "docs": [
              "The timestamp of this price update in seconds"
            ],
            "type": "i64"
          },
          {
            "name": "prevPublishTime",
            "docs": [
              "The timestamp of the previous price update. This field is intended to allow users to",
              "identify the single unique price update for any moment in time:",
              "for any time t, the unique update is the one such that prev_publish_time < t <= publish_time.",
              "",
              "Note that there may not be such an update while we are migrating to the new message-sending logic,",
              "as some price updates on pythnet may not be sent to other chains (because the message-sending",
              "logic may not have triggered). We can solve this problem by making the message-sending mandatory",
              "(which we can do once publishers have migrated over).",
              "",
              "Additionally, this field may be equal to publish_time if the message is sent on a slot where",
              "where the aggregation was unsuccesful. This problem will go away once all publishers have",
              "migrated over to a recent version of pyth-agent."
            ],
            "type": "i64"
          },
          {
            "name": "emaPrice",
            "type": "i64"
          },
          {
            "name": "emaConf",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "priceUpdateV2",
      "docs": [
        "A price update account. This account is used by the Pyth Receiver program to store a verified price update from a Pyth price feed.",
        "It contains:",
        "- `write_authority`: The write authority for this account. This authority can close this account to reclaim rent or update the account to contain a different price update.",
        "- `verification_level`: The [`VerificationLevel`] of this price update. This represents how many Wormhole guardian signatures have been verified for this price update.",
        "- `price_message`: The actual price update.",
        "- `posted_slot`: The slot at which this price update was posted."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "writeAuthority",
            "type": "pubkey"
          },
          {
            "name": "verificationLevel",
            "type": {
              "defined": {
                "name": "verificationLevel"
              }
            }
          },
          {
            "name": "priceMessage",
            "type": {
              "defined": {
                "name": "priceFeedMessage"
              }
            }
          },
          {
            "name": "postedSlot",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "settled",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "outcome",
            "docs": [
              "Raw Fp settlement price."
            ],
            "type": "i128"
          },
          {
            "name": "publishTime",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "tradeParams",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "nonce",
            "docs": [
              "Seeds the position PDA. Any value unused by this trader in this market."
            ],
            "type": "u64"
          },
          {
            "name": "newMu",
            "docs": [
              "Target curve, raw Fp values (value * 2^40)."
            ],
            "type": "i128"
          },
          {
            "name": "newSigma",
            "type": "i128"
          },
          {
            "name": "maxCollateral",
            "docs": [
              "Slippage guard, in token base units: fail if the curve moved and the",
              "required collateral is now higher than what the user agreed to."
            ],
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "traded",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "position",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "oldMu",
            "type": "i128"
          },
          {
            "name": "oldSigma",
            "type": "i128"
          },
          {
            "name": "newMu",
            "type": "i128"
          },
          {
            "name": "newSigma",
            "type": "i128"
          },
          {
            "name": "collateral",
            "type": "u64"
          },
          {
            "name": "tradeCount",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "verificationLevel",
      "docs": [
        "Pyth price updates are bridged to all blockchains via Wormhole.",
        "Using the price updates on another chain requires verifying the signatures of the Wormhole guardians.",
        "The usual process is to check the signatures for two thirds of the total number of guardians, but this can be cumbersome on Solana because of the transaction size limits,",
        "so we also allow for partial verification.",
        "",
        "This enum represents how much a price update has been verified:",
        "- If `Full`, we have verified the signatures for two thirds of the current guardians.",
        "- If `Partial`, only `num_signatures` guardian signatures have been checked.",
        "",
        "# Warning",
        "Using partially verified price updates is dangerous, as it lowers the threshold of guardians that need to collude to produce a malicious price update."
      ],
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "partial",
            "fields": [
              {
                "name": "numSignatures",
                "type": "u8"
              }
            ]
          },
          {
            "name": "full"
          }
        ]
      }
    }
  ]
};
