// SPDX-License-Identifier: MIT
pragma solidity ^0.8.21;

import "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";

contract Marketplace is ReentrancyGuard {
    struct Listing {
        address seller;
        address nftAddress;
        uint256 tokenId;
        uint256 price;
        bool isActive;
    }

    mapping(address => mapping(uint256 => Listing)) public listings;

    event Listed(address indexed seller, address indexed nftAddress, uint256 indexed tokenId, uint256 price);
    event Canceled(address indexed seller, address indexed nftAddress, uint256 indexed tokenId);
    event Purchased(address indexed buyer, address indexed seller, address indexed nftAddress, uint256 tokenId, uint256 price);

    function listNft(address _nftAddress, uint256 _tokenId, uint256 _price) external {
        require(_price > 0, "Harga harus lebih dari 0");
        IERC721 nft = IERC721(_nftAddress);
        require(nft.ownerOf(_tokenId) == msg.sender, "Bukan pemilik NFT");
        require(
            nft.getApproved(_tokenId) == address(this) || nft.isApprovedForAll(msg.sender, address(this)),
            "Marketplace belum di-approve"
        );

        listings[_nftAddress][_tokenId] = Listing(msg.sender, _nftAddress, _tokenId, _price, true);
        emit Listed(msg.sender, _nftAddress, _tokenId, _price);
    }

    function cancelListing(address _nftAddress, uint256 _tokenId) external {
        Listing storage listing = listings[_nftAddress][_tokenId];
        require(listing.seller == msg.sender, "Hanya seller yang bisa membatalkan");
        require(listing.isActive, "Listing tidak aktif");

        listing.isActive = false;
        emit Canceled(msg.sender, _nftAddress, _tokenId);
    }

    function buyNft(address _nftAddress, uint256 _tokenId) external payable nonReentrant {
        Listing storage listing = listings[_nftAddress][_tokenId];
        require(listing.isActive, "Listing tidak tersedia");
        require(msg.value == listing.price, "Harga tidak sesuai");

        listing.isActive = false;
        address seller = listing.seller;

        IERC721(_nftAddress).safeTransferFrom(seller, msg.sender, _tokenId);

        (bool success, ) = payable(seller).call{value: msg.value}("");
        require(success, "Gagal mengirim ETH");

        emit Purchased(msg.sender, seller, _nftAddress, _tokenId, listing.price);
    }
}