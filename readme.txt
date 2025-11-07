Group ID: 11
Members: 
TAN, Tun Jian and LEE, Ka Ho
tjtanaa@connect.ust.hk and khleeba@connect.ust.hk

We implemented a single-zone multi-pass blurring method based on the circle of confusion. 
To ensure the edge of the near blurry object to be blurry and it does not affect the object behind the near blurry object too much. We attenuate weight of the blurring kernel based on the distance of the pixel away from the edge of near blurry object.
We proposed a simple scheme, mixing gaussian blur and CoC, to hope to smoothen the transition from blurry region to sharp region.
The implementations are in `jsm/shaders/SWAPBlurShader.js` and `SWAPindex.html`.


How to run the program
1. Run `python3 -m http.server 8034` at the root directory.
2. Click `SWAPindexv2.html`.

Contributions
__TAN Tun Jian__: __50%__ (Scene setup in `SWAPindex.html` and implementation of `CoCBlurShader` in `static/jsm/shaders/SWAPBlurShader.js`)

__LEE Ka Ho__: __50%__ (Scene setup in `SWAPindex.html` and implementation of `DepthShader` and `SignedCoCShader` in `static/jsm/shaders/SWAPBlurShader.js`)