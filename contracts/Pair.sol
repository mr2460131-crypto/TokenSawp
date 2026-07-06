// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/utils/math/Math.sol";

contract Pair is ERC20 {
    address public token0;
    address public token1;

    uint256 public reserve0;
    uint256 public reserve1;

constructor(address _token0, address _token1) ERC20("Pair LP Token", "PAIR-LP") {
    token0 = _token0;
    token1 = _token1;
 }


   function addLiquidity(uint256 amount0, uint256 amount1) external {
            IERC20(token0).transferFrom(msg.sender, address(this), amount0);
            IERC20(token1).transferFrom(msg.sender, address(this), amount1);

            uint256 liquidity = Math.sqrt(amount0 * amount1);
            _mint(msg.sender, liquidity);

            reserve0 += amount0;
            reserve1 += amount1;
   }

   function swap(uint256 amountIn, address tokenIn) external {
    require(tokenIn == token0 || tokenIn == token1, "Invalid token");

    address tokenOut = tokenIn == token0 ? token1 : token0;
    uint256 reserveIn = tokenIn == token0 ? reserve0 : reserve1;
    uint256 reserveOut = tokenIn == token0 ? reserve1 : reserve0;

    IERC20(tokenIn).transferFrom(msg.sender, address(this), amountIn);

    uint256 amountInWithFee = amountIn * 997;
    uint256 numerator = amountInWithFee * reserveOut;
    uint256 denominator = (reserveIn * 1000) + amountInWithFee;
    uint256 amountOut = numerator / denominator;

    IERC20(tokenOut).transfer(msg.sender, amountOut);

          if (tokenIn == token0) {
              reserve0 += amountIn;
              reserve1 -= amountOut;
            } 
         else {reserve1 += amountIn;
               reserve0 -= amountOut;
                  }
    }

    function removeLiquidity(uint256 liquidityAmount) external {
                  uint256 totalSupply = totalSupply();

                  uint256 amount0 = (liquidityAmount * reserve0) / totalSupply;
                  uint256 amount1 = (liquidityAmount * reserve1) / totalSupply;

                _burn(msg.sender, liquidityAmount);

                reserve0 -= amount0;
                reserve1 -= amount1;

               IERC20(token0).transfer(msg.sender, amount0);
               IERC20(token1).transfer(msg.sender, amount1);
         }

}