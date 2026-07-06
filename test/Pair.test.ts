import { describe, it } from "node:test";
import { expect } from "chai";
import { network } from "hardhat";
import { parseEther, getAddress } from "viem";

// Hardhat 3: viem আর networkHelpers (loadFixture) connection থেকে আসে
const { viem, networkHelpers } = await network.getOrCreate();
const { loadFixture } = networkHelpers;

describe("Pair (Mini DEX) - 20 Tests", function () {
  // Fixture: প্রতিটা test আলাদাভাবে এটা call করবে (beforeEach না)
  async function deployPairFixture() {
    const [owner, otherAccount] = await viem.getWalletClients();

    const token0 = await viem.deployContract("TestToken", [
      "Token A",
      "TKA",
    ]);
    const token1 = await viem.deployContract("TestToken", [
      "Token B",
      "TKB",
    ]);

    const pair = await viem.deployContract("Pair", [
      token0.address,
      token1.address,
    ]);

    const publicClient = await viem.getPublicClient();

    return { pair, token0, token1, owner, otherAccount, publicClient };
  }

  // Helper: liquidity add করে fixture-এর উপরে (বারবার লিখতে না হয় তাই)
  async function addInitialLiquidity(pair: any, token0: any, token1: any) {
    const amount0 = parseEther("100");
    const amount1 = parseEther("200000");
    await token0.write.approve([pair.address, amount0]);
    await token1.write.approve([pair.address, amount1]);
    await pair.write.addLiquidity([amount0, amount1]);
    return { amount0, amount1 };
  }

  // ---------------- DEPLOYMENT TESTS ----------------

  // Test 1: Pair contract-এ token0, token1 address সঠিকভাবে সেট হয়েছে কিনা
  it("Test 1: should set token0 and token1 correctly on deployment", async function () {
    const { pair, token0, token1 } = await loadFixture(deployPairFixture);

    expect(getAddress(await pair.read.token0())).to.equal(
      getAddress(token0.address)
    );
    expect(getAddress(await pair.read.token1())).to.equal(
      getAddress(token1.address)
    );
  });

  // Test 2: Deploy হওয়ার পর reserve0, reserve1 শুরুতে 0 থাকা উচিত
  it("Test 2: should have zero reserves initially", async function () {
    const { pair } = await loadFixture(deployPairFixture);

    expect(await pair.read.reserve0()).to.equal(0n);
    expect(await pair.read.reserve1()).to.equal(0n);
  });

  // ---------------- ADD LIQUIDITY TESTS ----------------

  // Test 3: addLiquidity করলে provider-এর wallet থেকে token contract-এ চলে আসে
  it("Test 3: should transfer tokens from provider to pair on addLiquidity", async function () {
    const { pair, token0, token1 } = await loadFixture(deployPairFixture);

    const amount0 = parseEther("100");
    const amount1 = parseEther("200000");

    await token0.write.approve([pair.address, amount0]);
    await token1.write.approve([pair.address, amount1]);
    await pair.write.addLiquidity([amount0, amount1]);

    const pairToken0Balance = await token0.read.balanceOf([pair.address]);
    const pairToken1Balance = await token1.read.balanceOf([pair.address]);

    expect(pairToken0Balance).to.equal(amount0);
    expect(pairToken1Balance).to.equal(amount1);
  });

  // Test 4: addLiquidity-এর পর reserve0, reserve1 সঠিক amount-এ update হওয়া উচিত
  it("Test 4: should update reserve0 and reserve1 after addLiquidity", async function () {
    const { pair, token0, token1 } = await loadFixture(deployPairFixture);
    const { amount0, amount1 } = await addInitialLiquidity(
      pair,
      token0,
      token1
    );

    expect(await pair.read.reserve0()).to.equal(amount0);
    expect(await pair.read.reserve1()).to.equal(amount1);
  });

  // Test 5: প্রথমবার liquidity add করলে LP token mint হওয়া উচিত (0-এর বেশি)
  it("Test 5: should mint LP tokens greater than zero on first addLiquidity", async function () {
    const { pair, token0, token1, owner } = await loadFixture(
      deployPairFixture
    );
    await addInitialLiquidity(pair, token0, token1);

    const lpBalance = await pair.read.balanceOf([owner.account.address]);
    expect(lpBalance).to.be.gt(0n);
  });

  // Test 6: LP token amount sqrt(amount0 * amount1) formula মেনে চলা উচিত
  it("Test 6: LP token minted should equal sqrt(amount0 * amount1)", async function () {
    const { pair, token0, token1, owner } = await loadFixture(
      deployPairFixture
    );
    const { amount0, amount1 } = await addInitialLiquidity(
      pair,
      token0,
      token1
    );

    const product = amount0 * amount1;
    const expectedLiquidity = bigIntSqrt(product);

    const lpBalance = await pair.read.balanceOf([owner.account.address]);
    expect(lpBalance).to.equal(expectedLiquidity);
  });

  // Test 7: approve না করে addLiquidity call করলে revert হওয়া উচিত
  it("Test 7: should revert addLiquidity without approval", async function () {
    const { pair } = await loadFixture(deployPairFixture);

    let reverted = false;
    try {
      await pair.write.addLiquidity([parseEther("100"), parseEther("200000")]);
    } catch (err) {
      reverted = true;
    }
    expect(reverted).to.equal(true);
  });

  // Test 8: একাধিক provider liquidity add করতে পারবে (second provider ভিন্ন account থেকে)
  it("Test 8: should allow a second liquidity provider to add liquidity", async function () {
    const { pair, token0, token1, otherAccount } = await loadFixture(
      deployPairFixture
    );
    await addInitialLiquidity(pair, token0, token1);

    // otherAccount-কে কিছু token পাঠাও যাতে সে liquidity দিতে পারে
    await token0.write.transfer([
      otherAccount.account.address,
      parseEther("50"),
    ]);
    await token1.write.transfer([
      otherAccount.account.address,
      parseEther("100000"),
    ]);

    const token0AsOther = await viem.getContractAt(
      "TestToken",
      token0.address,
      { client: { wallet: otherAccount } }
    );
    const token1AsOther = await viem.getContractAt(
      "TestToken",
      token1.address,
      { client: { wallet: otherAccount } }
    );
    const pairAsOther = await viem.getContractAt("Pair", pair.address, {
      client: { wallet: otherAccount },
    });

    await token0AsOther.write.approve([pair.address, parseEther("50")]);
    await token1AsOther.write.approve([pair.address, parseEther("100000")]);
    await pairAsOther.write.addLiquidity([
      parseEther("50"),
      parseEther("100000"),
    ]);

    const otherLpBalance = await pair.read.balanceOf([
      otherAccount.account.address,
    ]);
    expect(otherLpBalance).to.be.gt(0n);
  });

  // ---------------- SWAP TESTS ----------------

  // Test 9: token0 দিয়ে token1 swap করলে সঠিকভাবে token1 পাওয়া যাওয়া উচিত
  it("Test 9: should swap token0 for token1 successfully", async function () {
    const { pair, token0, token1, owner } = await loadFixture(
      deployPairFixture
    );
    await addInitialLiquidity(pair, token0, token1);

    const swapAmount = parseEther("10");
    await token0.write.approve([pair.address, swapAmount]);

    const balanceBefore = await token1.read.balanceOf([
      owner.account.address,
    ]);
    await pair.write.swap([swapAmount, token0.address]);
    const balanceAfter = await token1.read.balanceOf([owner.account.address]);

    expect(balanceAfter).to.be.gt(balanceBefore);
  });

  // Test 10: token1 দিয়ে token0 swap করলে সঠিকভাবে token0 পাওয়া যাওয়া উচিত (উল্টো দিক)
  it("Test 10: should swap token1 for token0 successfully", async function () {
    const { pair, token0, token1, owner } = await loadFixture(
      deployPairFixture
    );
    await addInitialLiquidity(pair, token0, token1);

    const swapAmount = parseEther("5000");
    await token1.write.approve([pair.address, swapAmount]);

    const balanceBefore = await token0.read.balanceOf([
      owner.account.address,
    ]);
    await pair.write.swap([swapAmount, token1.address]);
    const balanceAfter = await token0.read.balanceOf([owner.account.address]);

    expect(balanceAfter).to.be.gt(balanceBefore);
  });

  // Test 11: swap-এর পর reserve0 বাড়া উচিত, reserve1 কমা উচিত (token0 input case)
  it("Test 11: should increase reserve0 and decrease reserve1 after token0->token1 swap", async function () {
    const { pair, token0, token1 } = await loadFixture(deployPairFixture);
    await addInitialLiquidity(pair, token0, token1);

    const reserve0Before = await pair.read.reserve0();
    const reserve1Before = await pair.read.reserve1();

    const swapAmount = parseEther("10");
    await token0.write.approve([pair.address, swapAmount]);
    await pair.write.swap([swapAmount, token0.address]);

    const reserve0After = await pair.read.reserve0();
    const reserve1After = await pair.read.reserve1();

    expect(reserve0After).to.be.gt(reserve0Before);
    expect(reserve1After).to.be.lt(reserve1Before);
  });

  // Test 12: swap-এর পর reserve1 বাড়া উচিত, reserve0 কমা উচিত (token1 input case)
  it("Test 12: should increase reserve1 and decrease reserve0 after token1->token0 swap", async function () {
    const { pair, token0, token1 } = await loadFixture(deployPairFixture);
    await addInitialLiquidity(pair, token0, token1);

    const reserve0Before = await pair.read.reserve0();
    const reserve1Before = await pair.read.reserve1();

    const swapAmount = parseEther("5000");
    await token1.write.approve([pair.address, swapAmount]);
    await pair.write.swap([swapAmount, token1.address]);

    const reserve0After = await pair.read.reserve0();
    const reserve1After = await pair.read.reserve1();

    expect(reserve1After).to.be.gt(reserve1Before);
    expect(reserve0After).to.be.lt(reserve0Before);
  });

  // Test 13: ভুল/অচেনা token address দিয়ে swap করলে "Invalid token" error দিয়ে revert হওয়া উচিত
  it("Test 13: should revert swap with invalid token address", async function () {
    const { pair, token0, token1 } = await loadFixture(deployPairFixture);
    await addInitialLiquidity(pair, token0, token1);

    const invalidToken = getAddress(
      "0x000000000000000000000000000000000000dd"
    );

    let errorMessage = "";
    try {
      await pair.write.swap([parseEther("1"), invalidToken]);
    } catch (err: any) {
      errorMessage = err?.message ?? String(err);
    }
    expect(errorMessage).to.include("Invalid token");
  });

  // Test 14: approve না করে swap করলে revert হওয়া উচিত
  it("Test 14: should revert swap without approval", async function () {
    const { pair, token0, token1 } = await loadFixture(deployPairFixture);
    await addInitialLiquidity(pair, token0, token1);

    let reverted = false;
    try {
      await pair.write.swap([parseEther("10"), token0.address]);
    } catch (err) {
      reverted = true;
    }
    expect(reverted).to.equal(true);
  });

  // Test 15: 0.3% fee-এর কারণে output সবসময় fee-ছাড়া (no-fee) হিসাবের চেয়ে কম হওয়া উচিত
  it("Test 15: output amount should be less than no-fee theoretical amount (fee applied)", async function () {
    const { pair, token0, token1, owner } = await loadFixture(
      deployPairFixture
    );
    const { amount0, amount1 } = await addInitialLiquidity(
      pair,
      token0,
      token1
    );

    const swapAmount = parseEther("10");
    await token0.write.approve([pair.address, swapAmount]);

    const balanceBefore = await token1.read.balanceOf([
      owner.account.address,
    ]);
    await pair.write.swap([swapAmount, token0.address]);
    const balanceAfter = await token1.read.balanceOf([owner.account.address]);
    const actualOut = balanceAfter - balanceBefore;

    // Fee ছাড়া হিসাব (theoretical, no fee)
    const noFeeOut = (swapAmount * amount1) / (amount0 + swapAmount);

    expect(actualOut).to.be.lt(noFeeOut);
  });

  // Test 16: বড় swap amount দিলে per-unit price খারাপ হয় (slippage বেশি হয়)
  it("Test 16: larger swap amount should result in worse effective price (slippage)", async function () {
    const { pair, token0, token1, owner } = await loadFixture(
      deployPairFixture
    );
    await addInitialLiquidity(pair, token0, token1);

    const smallSwap = parseEther("1");
    await token0.write.approve([pair.address, smallSwap]);
    const before1 = await token1.read.balanceOf([owner.account.address]);
    await pair.write.swap([smallSwap, token0.address]);
    const after1 = await token1.read.balanceOf([owner.account.address]);
    const smallOut = after1 - before1;
    const smallRate = (smallOut * 10n ** 18n) / smallSwap;

    const bigSwap = parseEther("50");
    await token0.write.approve([pair.address, bigSwap]);
    const before2 = await token1.read.balanceOf([owner.account.address]);
    await pair.write.swap([bigSwap, token0.address]);
    const after2 = await token1.read.balanceOf([owner.account.address]);
    const bigOut = after2 - before2;
    const bigRate = (bigOut * 10n ** 18n) / bigSwap;

    expect(bigRate).to.be.lt(smallRate);
  });

  // ---------------- REMOVE LIQUIDITY TESTS ----------------

  // Test 17: removeLiquidity করলে LP token burn হওয়া উচিত (balance 0 হয়ে যাওয়া, পুরো liquidity তুললে)
  it("Test 17: should burn LP tokens on full removeLiquidity", async function () {
    const { pair, token0, token1, owner } = await loadFixture(
      deployPairFixture
    );
    await addInitialLiquidity(pair, token0, token1);

    const lpBalance = await pair.read.balanceOf([owner.account.address]);
    await pair.write.removeLiquidity([lpBalance]);

    const lpBalanceAfter = await pair.read.balanceOf([owner.account.address]);
    expect(lpBalanceAfter).to.equal(0n);
  });

  // Test 18: removeLiquidity করলে token0, token1 proportional অনুযায়ী ফেরত পাওয়া উচিত
  it("Test 18: should return proportional token0 and token1 on removeLiquidity", async function () {
    const { pair, token0, token1, owner } = await loadFixture(
      deployPairFixture
    );
    await addInitialLiquidity(pair, token0, token1);

    const lpBalance = await pair.read.balanceOf([owner.account.address]);

    const token0Before = await token0.read.balanceOf([owner.account.address]);
    const token1Before = await token1.read.balanceOf([owner.account.address]);

    await pair.write.removeLiquidity([lpBalance]);

    const token0After = await token0.read.balanceOf([owner.account.address]);
    const token1After = await token1.read.balanceOf([owner.account.address]);

    expect(token0After).to.be.gt(token0Before);
    expect(token1After).to.be.gt(token1Before);
  });

  // Test 19: পুরো liquidity remove করলে reserve0, reserve1 আবার 0 হয়ে যাওয়া উচিত
  it("Test 19: reserves should return to zero after full removeLiquidity", async function () {
    const { pair, token0, token1, owner } = await loadFixture(
      deployPairFixture
    );
    await addInitialLiquidity(pair, token0, token1);

    const lpBalance = await pair.read.balanceOf([owner.account.address]);
    await pair.write.removeLiquidity([lpBalance]);

    expect(await pair.read.reserve0()).to.equal(0n);
    expect(await pair.read.reserve1()).to.equal(0n);
  });

  // Test 20: আংশিক (partial) liquidity remove করলে বাকি অংশ pool-এ থেকে যাওয়া উচিত
  it("Test 20: should allow partial liquidity removal, leaving remaining reserves", async function () {
    const { pair, token0, token1, owner } = await loadFixture(
      deployPairFixture
    );
    await addInitialLiquidity(pair, token0, token1);

    const lpBalance = await pair.read.balanceOf([owner.account.address]);
    const halfLp = lpBalance / 2n;

    await pair.write.removeLiquidity([halfLp]);

    const reserve0After = await pair.read.reserve0();
    const reserve1After = await pair.read.reserve1();

    expect(reserve0After).to.be.gt(0n);
    expect(reserve1After).to.be.gt(0n);
  });
});

// Helper function: BigInt দিয়ে integer square root (Solidity Math.sqrt-এর মতো Babylonian method)
function bigIntSqrt(value: bigint): bigint {
  if (value < 0n) {
    throw new Error("square root of negative numbers is not supported");
  }
  if (value < 2n) {
    return value;
  }
  let x0 = value / 2n;
  let x1 = (x0 + value / x0) / 2n;
  while (x1 < x0) {
    x0 = x1;
    x1 = (x0 + value / x0) / 2n;
  }
  return x0;
}
