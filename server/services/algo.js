const algosdk = require("algosdk");

const algodClient = new algosdk.Algodv2(
  "",
  "https://testnet-api.algonode.cloud",
  ""
);

async function getBlockchainStatus() {
  try {
    const status = await algodClient.status().do();

    return {
      success: true,
      network: "Algorand TestNet",
      lastRound: status["last-round"],
    };
  } catch (err) {
    return {
      success: false,
      error: err.message,
    };
  }
}

module.exports = {
  algodClient,
  getBlockchainStatus,
};