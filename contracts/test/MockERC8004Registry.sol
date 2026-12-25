// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Minimal mock ERC-721 / ERC-8004 registry used exclusively by local EVM unit tests.
contract MockERC8004Registry {
    mapping(uint256 => address) private _owners;
    mapping(uint256 => string) private _uris;
    mapping(address => uint256) private _balances;

    function mint(uint256 tokenId, address to, string calldata uri) external {
        require(_owners[tokenId] == address(0), "exists");
        _owners[tokenId] = to;
        _uris[tokenId] = uri;
        _balances[to] += 1;
    }

    function setTokenURI(uint256 tokenId, string calldata newUri) external {
        require(_owners[tokenId] != address(0), "missing");
        _uris[tokenId] = newUri;
    }

    function transferToken(uint256 tokenId, address newOwner) external {
        address prev = _owners[tokenId];
        require(prev != address(0), "missing");
        _balances[prev] -= 1;
        _owners[tokenId] = newOwner;
        _balances[newOwner] += 1;
    }

    function burn(uint256 tokenId) external {
        address prev = _owners[tokenId];
        require(prev != address(0), "missing");
        _balances[prev] -= 1;
        delete _owners[tokenId];
        delete _uris[tokenId];
    }

    function ownerOf(uint256 tokenId) external view returns (address) {
        address o = _owners[tokenId];
        require(o != address(0), "nonexistent");
        return o;
    }

    function tokenURI(uint256 tokenId) external view returns (string memory) {
        require(_owners[tokenId] != address(0), "nonexistent");
        return _uris[tokenId];
    }

    function balanceOf(address owner) external view returns (uint256) {
        return _balances[owner];
    }
}
