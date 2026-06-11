import hre from "hardhat";

const main = async () => {
  const [deployer] = await hre.viem.getWalletClients();

  const roleManager = await hre.viem.deployContract("RoleManager", [
    deployer.account.address,
  ]);
  const announcementLog = await hre.viem.deployContract("AnnouncementLog", [
    roleManager.address,
  ]);
  const documentRegistry = await hre.viem.deployContract("DocumentRegistry", [
    roleManager.address,
  ]);
  const acknowledgmentLog = await hre.viem.deployContract("AcknowledgmentLog", [
    roleManager.address,
    announcementLog.address,
  ]);

  console.log(
    JSON.stringify(
      {
        deployer: deployer.account.address,
        roleManager: roleManager.address,
        announcementLog: announcementLog.address,
        documentRegistry: documentRegistry.address,
        acknowledgmentLog: acknowledgmentLog.address,
      },
      null,
      2,
    ),
  );
};

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
