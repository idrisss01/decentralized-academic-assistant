import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { keccak256, parseEventLogs, stringToHex } from "viem";

const bytes32 = (value: string) => keccak256(stringToHex(value));

async function expectRevert(action: Promise<unknown>, expected: RegExp) {
  await assert.rejects(action, expected);
}

async function deployFixture() {
  const { viem } = await network.create();
  const publicClient = await viem.getPublicClient();
  const [deployer, professor, studentMf1, studentMf2] =
    await viem.getWalletClients();

  const roleManager = await viem.deployContract("RoleManager", [
    deployer.account.address,
  ]);
  const announcementLog = await viem.deployContract("AnnouncementLog", [
    roleManager.address,
  ]);
  const documentRegistry = await viem.deployContract("DocumentRegistry", [
    roleManager.address,
  ]);
  const acknowledgmentLog = await viem.deployContract("AcknowledgmentLog", [
    roleManager.address,
    announcementLog.address,
  ]);

  const mf1 = bytes32("MF1");
  const mf2 = bytes32("MF2");

  await roleManager.write.assignProfessor([professor.account.address], {
    account: deployer.account,
  });
  await roleManager.write.assignStudent([studentMf1.account.address, mf1], {
    account: deployer.account,
  });
  await roleManager.write.assignStudent([studentMf2.account.address, mf2], {
    account: deployer.account,
  });

  return {
    publicClient,
    deployer,
    professor,
    studentMf1,
    studentMf2,
    mf1,
    mf2,
    roleManager,
    announcementLog,
    documentRegistry,
    acknowledgmentLog,
  };
}

describe("Decentralised Academic Assistant contracts", function () {
  it("assigns roles and group membership through RoleManager", async function () {
    const { roleManager, professor, studentMf1, mf1 } = await deployFixture();

    assert.equal(
      await roleManager.read.isProfessor([professor.account.address]),
      true,
    );
    assert.equal(
      await roleManager.read.isStudent([studentMf1.account.address]),
      true,
    );
    assert.equal(
      await roleManager.read.getGroup([studentMf1.account.address]),
      mf1,
    );
  });

  it("lets professors publish announcements and emits auditable events", async function () {
    const { announcementLog, professor, publicClient, mf1 } =
      await deployFixture();
    const contentHash = bytes32("exam on friday");

    const tx = await announcementLog.write.publish(
      [contentHash, bytes32("exam"), mf1, "ipfs://announcement-1"],
      {
        account: professor.account,
      },
    );
    const receipt = await publicClient.waitForTransactionReceipt({ hash: tx });
    const logs = parseEventLogs({
      abi: announcementLog.abi,
      eventName: "AnnouncementPublished",
      logs: receipt.logs,
    });

    assert.equal(await announcementLog.read.announcementCount(), 1n);
    assert.equal(await announcementLog.read.verify([1n, contentHash]), true);
    assert.equal(logs.length, 1);
    assert.equal(
      logs[0].args.publisher.toLowerCase(),
      professor.account.address.toLowerCase(),
    );
    assert.equal(logs[0].args.targetGroup, mf1);
  });

  it("rejects announcement publishing by students", async function () {
    const { announcementLog, studentMf1, mf1 } = await deployFixture();

    await expectRevert(
      announcementLog.write.publish(
        [bytes32("tamper"), bytes32("exam"), mf1, "ipfs://bad"],
        {
          account: studentMf1.account,
        },
      ),
      /UnauthorizedProfessor|revert/i,
    );
  });

  it("registers and verifies document hashes", async function () {
    const { documentRegistry, professor, mf1 } = await deployFixture();
    const fileHash = bytes32("exercise sheet pdf bytes");

    await documentRegistry.write.register(
      [fileHash, "exercise-1.pdf", mf1, "ipfs://exercise-1"],
      {
        account: professor.account,
      },
    );

    assert.equal(
      await documentRegistry.read.verifyDocument([1n, fileHash]),
      true,
    );
    assert.equal(
      await documentRegistry.read.verifyDocument([1n, bytes32("tampered")]),
      false,
    );
  });

  it("lets only students in the target group acknowledge and blocks duplicates", async function () {
    const {
      announcementLog,
      acknowledgmentLog,
      professor,
      studentMf1,
      studentMf2,
      mf1,
    } = await deployFixture();

    await announcementLog.write.publish(
      [bytes32("mf1 exam"), bytes32("exam"), mf1, "ipfs://announcement-2"],
      {
        account: professor.account,
      },
    );

    await acknowledgmentLog.write.acknowledge([1n], {
      account: studentMf1.account,
    });
    assert.equal(
      await acknowledgmentLog.read.hasAcknowledged([
        1n,
        studentMf1.account.address,
      ]),
      true,
    );

    await expectRevert(
      acknowledgmentLog.write.acknowledge([1n], {
        account: studentMf1.account,
      }),
      /AlreadyAcknowledged|revert/i,
    );
    await expectRevert(
      acknowledgmentLog.write.acknowledge([1n], {
        account: studentMf2.account,
      }),
      /WrongGroup|revert/i,
    );
  });
});
