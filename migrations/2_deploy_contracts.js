const Marketplace = artifacts.require("Marketplace");

module.exports = async function (deployer) {
  await deployer.deploy(Marketplace);
  const marketplaceInstance = await Marketplace.deployed();
  console.log("Marketplace deployed at:", marketplaceInstance.address);
};
