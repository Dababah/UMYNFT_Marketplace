let web3;
let nftContract;
let marketplaceContract;
let userAddress = null;

// Konfigurasi Alamat Kontrak
const nftAddress = "0x61E90c3E820e1DDEd083DDaaDFcf8a640c5449f0";
const marketplaceAddress = "0x5aA862A00bA033aA6fD947Fb053489aa50515993";

// Helper: Konversi IPFS ke HTTP Gateway
function toGatewayUrl(ipfsUrl) {
  if (!ipfsUrl) return "https://via.placeholder.com/300?text=No+Image";
  return ipfsUrl.trim().replace(/^ipfs:\/\//, "https://ipfs.io/ipfs/");
}

/**
 * FUNGSI LOGIN MANUAL
 */
async function init() {
  const manualInput = document.getElementById("manualAddress");
  const inputAddr = manualInput.value.trim();

  if (!inputAddr || !/^0x[a-fA-F0-9]{40}$/.test(inputAddr)) {
    return alert("Silakan masukkan alamat Sepolia yang valid (0x...)!");
  }

  if (!window.ethereum) {
    return alert("MetaMask tidak terdeteksi!");
  }

  web3 = new Web3(window.ethereum);

  try {
    // Set userAddress dari input manual
    userAddress = inputAddr.toLowerCase();
    window.userAddress = userAddress;

    // Update Tampilan UI
    document.getElementById("account").innerText = userAddress;
    document.getElementById("nftAddr").innerText = nftAddress;
    document.getElementById("marketAddr").innerText = marketplaceAddress;
    document.getElementById("walletInfo").classList.remove("d-none");

    const connectBtn = document.getElementById("connectBtn");
    connectBtn.innerText = "Logged In";
    connectBtn.classList.replace("btn-primary", "btn-success");

    manualInput.classList.add("d-none");

    // Inisialisasi Kontrak
    nftContract = new web3.eth.Contract(NFT_ABI, nftAddress);
    marketplaceContract = new web3.eth.Contract(MARKET_ABI, marketplaceAddress);

    loadMarketplace();
    updateStatus("Berhasil masuk sebagai " + userAddress);

    if (
      !document.getElementById("page-inventory").classList.contains("d-none")
    ) {
      loadInventory();
    }
  } catch (err) {
    console.error("Login Error:", err);
    updateStatus("Gagal Login: " + err.message, "", true);
  }
}

/**
 * PROTEKSI TRANSAKSI
 */
async function verifyWalletSession() {
  if (!window.ethereum) return false;

  const accounts = await ethereum.request({ method: "eth_accounts" });
  if (accounts.length === 0) {
    alert("Hubungkan MetaMask Anda terlebih dahulu!");
    return false;
  }

  const activeMetaMaskAddr = accounts[0].toLowerCase();
  if (activeMetaMaskAddr !== userAddress) {
    alert(
      `Peringatan! Akun MetaMask aktif (${activeMetaMaskAddr.slice(
        0,
        6
      )}...) berbeda dengan akun login Anda. Silakan samakan akun di MetaMask!`
    );
    return false;
  }
  return true;
}

// --- UI STATUS ---
function updateStatus(msg, hash = "", isError = false) {
  const container = document.getElementById("statusContainer");
  if (!container) return;

  container.classList.remove("d-none");
  const statusText = document.getElementById("statusText");
  statusText.innerText = msg;
  statusText.className = isError ? "text-danger" : "text-success";

  const txEl = document.getElementById("txHash");
  if (hash && txEl) {
    txEl.innerHTML = `
            <div class="mt-2 p-2 bg-dark rounded border border-secondary text-start">
                <div class="small text-muted mb-1">TRANSACTION HASH:</div>
                <div class="text-break font-monospace x-small text-success">${hash}</div>
                <a href="https://sepolia.etherscan.io/tx/${hash}" target="_blank" class="btn btn-sm btn-outline-primary mt-2 py-0 x-small">Cek di Etherscan ↗</a>
            </div>`;
  } else if (txEl) {
    txEl.innerHTML = "";
  }
}

function hideStatus() {
  const container = document.getElementById("statusContainer");
  if (container) container.classList.add("d-none");
}

// --- LOGIKA SMART CONTRACT ---

async function handleMint() {
  if (!(await verifyWalletSession())) return;
  const tokenURI = document.getElementById("mintTokenURI").value.trim();
  if (!tokenURI) return alert("Masukkan URI!");

  try {
    updateStatus("Menunggu konfirmasi dompet...");
    await nftContract.methods
      .mintNFT(userAddress, tokenURI)
      .send({ from: userAddress })
      .on("transactionHash", (hash) => updateStatus("Proses Minting...", hash))
      .on("receipt", (receipt) => {
        updateStatus("Berhasil Dicetak!", receipt.transactionHash);
        document.getElementById("mintTokenURI").value = "";
        setTimeout(() => {
          hideStatus();
          loadInventory();
        }, 3000);
      });
  } catch (e) {
    updateStatus("Gagal: " + e.message, "", true);
  }
}

async function loadInventory() {
  if (!userAddress) return;
  const container = document.getElementById("myNftList");
  container.innerHTML =
    '<div class="col-12 text-center p-5"><div class="spinner-border text-primary"></div></div>';

  let html = "";
  let found = false;

  for (let i = 1; i <= 20; i++) {
    try {
      const owner = await nftContract.methods.ownerOf(i).call();
      if (owner.toLowerCase() === userAddress) {
        found = true;
        const uri = await nftContract.methods.tokenURI(i).call();
        const meta = await fetch(toGatewayUrl(uri)).then((r) => r.json());

        html += `
                    <div class="col">
                        <div class="card h-100 bg-dark text-white border-secondary">
                            <img src="${toGatewayUrl(
                              meta.image
                            )}" class="card-img-top" style="height:180px; object-fit:cover;">
                            <div class="card-body p-2">
                                <h6 class="small fw-bold">${
                                  meta.name || "NFT"
                                } #${i}</h6>
                                <div class="input-group input-group-sm">
                                    <input type="number" id="price-${i}" class="form-control" placeholder="ETH">
                                    <button class="btn btn-success" onclick="handleList(${i})">Sell</button>
                                </div>
                            </div>
                        </div>
                    </div>`;
      }
    } catch (e) {}
  }
  container.innerHTML = found
    ? html
    : '<p class="text-center w-100 text-muted">Koleksi kosong.</p>';
}

async function loadMarketplace() {
  const container = document.getElementById("activeListings");
  container.innerHTML =
    '<div class="col-12 text-center p-5"><div class="spinner-border text-primary"></div></div>';

  try {
    const events = await marketplaceContract.getPastEvents("Listed", {
      fromBlock: 0,
      toBlock: "latest",
    });
    let html = "";
    let count = 0;

    for (const ev of events) {
      const { seller, tokenId, price } = ev.returnValues;
      const listing = await marketplaceContract.methods
        .listings(nftAddress, tokenId)
        .call();
      if (!listing.isActive) continue;

      const uri = await nftContract.methods.tokenURI(tokenId).call();
      const meta = await fetch(toGatewayUrl(uri)).then((r) => r.json());
      const priceEth = web3.utils.fromWei(price, "ether");
      const isOwner = userAddress && seller.toLowerCase() === userAddress;

      html += `
                <div class="col">
                    <div class="card h-100 bg-dark text-white border-secondary">
                        <img src="${toGatewayUrl(
                          meta.image
                        )}" class="card-img-top" style="height:180px; object-fit:cover;">
                        <div class="card-body p-2">
                            <h6 class="small fw-bold">${
                              meta.name || "NFT"
                            } #${tokenId}</h6>
                            <p class="text-primary small mb-2">${priceEth} ETH</p>
                            ${
                              isOwner
                                ? `<button class="btn btn-outline-danger btn-sm w-100" onclick="handleCancel(${tokenId})">Batalkan</button>`
                                : `<button class="btn btn-primary btn-sm w-100" onclick="handleBuy(${tokenId}, '${price}')">Beli Sekarang</button>`
                            }
                        </div>
                    </div>
                </div>`;
      count++;
    }
    container.innerHTML =
      count > 0
        ? html
        : '<p class="text-center w-100 text-muted">Pasar Kosong.</p>';
  } catch (err) {
    container.innerHTML = '<p class="text-danger">Gagal memuat pasar.</p>';
  }
}

async function handleList(tokenId) {
  if (!(await verifyWalletSession())) return;
  const price = document.getElementById(`price-${tokenId}`).value;
  const priceWei = web3.utils.toWei(price, "ether");

  try {
    updateStatus("Langkah 1/2: Approve NFT...");
    await nftContract.methods
      .approve(marketplaceAddress, tokenId)
      .send({ from: userAddress });
    updateStatus("Langkah 2/2: Listing...");
    await marketplaceContract.methods
      .listNft(nftAddress, tokenId, priceWei)
      .send({ from: userAddress })
      .on("receipt", (r) => {
        updateStatus("Sukses Listing!", r.transactionHash);
        setTimeout(() => {
          loadMarketplace();
          loadInventory();
          hideStatus();
        }, 2000);
      });
  } catch (e) {
    updateStatus("Gagal: " + e.message, "", true);
  }
}

async function handleCancel(tokenId) {
  if (!(await verifyWalletSession())) return;
  try {
    updateStatus("Membatalkan...");
    await marketplaceContract.methods
      .cancelListing(nftAddress, tokenId)
      .send({ from: userAddress })
      .on("receipt", () => {
        updateStatus("Dibatalkan!");
        setTimeout(() => {
          loadMarketplace();
          hideStatus();
        }, 2000);
      });
  } catch (e) {
    updateStatus("Error: " + e.message, "", true);
  }
}

async function handleBuy(tokenId, price) {
  if (!(await verifyWalletSession())) return;
  try {
    updateStatus("Sedang Memproses Pembelian...");
    await marketplaceContract.methods
      .buyNft(nftAddress, tokenId)
      .send({
        from: userAddress,
        value: price,
      })
      .on("receipt", (r) => {
        updateStatus("Pembelian Berhasil!", r.transactionHash);
        setTimeout(() => {
          loadMarketplace();
          loadInventory();
          hideStatus();
        }, 3000);
      });
  } catch (e) {
    updateStatus("Gagal Membeli: " + e.message, "", true);
  }
}

// OTOMATISASI SINKRONISASI METAMASK
if (window.ethereum) {
  window.ethereum.on("accountsChanged", function (accounts) {
    if (accounts.length > 0) {
      const newAddr = accounts[0].toLowerCase();
      userAddress = newAddr;
      const inputField = document.getElementById("manualAddress");
      if (inputField) inputField.value = newAddr;

      // Re-inisialisasi agar data UI berubah (Inventory & Marketplace)
      init();
    } else {
      location.reload();
    }
  });
}
