# Realiztic Depth-of-Field (DoF) Blurring Based on Physical Circle of Confusion (CoC) Shader


## Abstract
This project has implemented a single-zone multi-pass depth-of-field blurring of a pinhole camera based on the physical phenomenon known as 
circle of confusion. The project create a realistic depth-of-field blurring tool optimized for webgl with 3.1x speed up compared to the basedline. The implementations are in `jsm/shaders/SWAPBlurShader.js` and `SWAPindex.html`.

## How to run the program
1. Run `python3 -m http.server 8034` at the root directory.
2. Click `SWAPindex.html`.

## Introduction
This is a project that implemented a single-zone multi-pass blurring method based on the physical phenomenon known as 
circle of confusion. The lenses of the of the camera is assumed to be circular and aperture is circular as well. The
circle of confusion can be computed as follows.

![Circle of Confusion](./img/CoC_diagram.png)

__Caption__: Image showing the computation of circle of confusion. From
Engel, W. (2018). Gpu pro 360 guide to image space. CRC Press LLC.

major technical and programming challenges

Since this is a single-zone blurring, we have to ensure that the edge of the near blurry object to be blurry. At the sametime, the texture of the blurry edges should not affect the object behind the near blurry object too much. A scheme that, we have deviced is to attenuate weight of the blurring kernel based on the distance of the pixel away from the edge of near blurry object.

The implementations are in `jsm/shaders/SWAPBlurShader.js` and `SWAPindex.html`.


## Interface 
![GUI](./img/gui.png)


## Changeable Parameters.

1. __focalLength__
2. __CoCPerPixel__ (Points which have CoC less than CoCPerPixel will be in focus)
3. __maxCoC__ (Clip the maximum CoC could happened in the scene to control blurring effect)
4. __aperture__ (Control the aperture of the camera. This parameter will affect the CoC values of points)
5. __focusDistance__ (This is the focus distance from the camera)
6. __depthDiffClip__ (This is a hyperparameter to smooth the blurring at the edge of object)
7. __mode__ (0: Visualize CoCBlurring, 1: Visualize Color Texture, 2: Visualize Depth, 3: Visualize SignedCoC, 4: Visualize Horizontal Blurred Image)

# Implementation

## Pipeline
Initialize the Scene
- Camera
- Controls (OrbitControls, provided by three.js)
- Stats monitor (Stats, provided by three.js)
- Parameter Interface  (GUI, provided by three.js)

Load the objects on the Scene
(The assets are obtained from three.js.)
- The monkeys
- The background
- The balls
- Lightings

Application of Depth of Field Effect

## Depth of Field Effect Implementation
1. Compute Color Texture
2. Compute Depth Texture
3. Compute SignedCoC Texture
4. Horizontal Blurring
5. Vertical Blurring

### Step 1:
Rasterize the scene to the `rtHorizontalTextureColor` texture using three.js default rendering functions.

### Step 2:
Compute the Depth Texture using the written glsl `CoCDepthShader`. The depth is normalized in a
non-linear way as in most cases, we prefer to have higher precision information about closer object than that
of a further object.


```
    //vertex shader
    varying float vViewZDepth;

    void main() {

        #include <begin_vertex>
        #include <project_vertex>

        vViewZDepth = -mvPosition.z;

    }

    
    // fragment shader
    uniform float mNear;
    uniform float mFar;

    varying float vViewZDepth;

    void main() {
        
        float color = 1.0 - smoothstep( mNear, mFar, vViewZDepth );
        gl_FragColor = vec4( vec3( color ), 1.0 );


    }
```

### Step 3:
There are
various way to compute the CoC approximation in a simulated environment. We
have chosen to compute the CoC based on the formulation from
_Engel, W. (2018). Gpu pro 360 guide to image space. CRC Press LLC._ as mentioned
in the figure in the introduction. The scale factor is compute to scale the CoC to the
unit used in the simulated environment.

```
    // vertex shader

   varying float vViewZDepth;
    void main() {

        #include <begin_vertex>
        #include <project_vertex>

        vViewZDepth = -mvPosition.z;
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

    }

    // fragment shader
    uniform float aperture;
    uniform float focalLength;
    uniform float focusDistance;
    uniform float imgDistance;
    uniform float mNear;
    uniform float mFar;
    uniform float minCoC;
    uniform float maxCoC;
    uniform float scale;


    varying float vViewZDepth;


    float saturate( float x ) {

        return max( 0.0, min( 1.0 , x ) );

    }
    
    float smoothSignedCoC(float  minCoC, float maxCoC, float CoC ) {

        float x = saturate( ( CoC - minCoC ) / ( maxCoC - minCoC ) );
        return x;

    }


    void main() {
        float SignedCoC = (vViewZDepth - focusDistance) * scale;
        // float color = SignedCoC * 0.5 + 0.5;
        float color = smoothSignedCoC(-maxCoC, maxCoC, SignedCoC);
        gl_FragColor = vec4( vec3( color ), 1.0 );
    }
```


### Step 4 and 5: Blurring
Since gaussian kernel is mathematically separable. Thus, we have implemented the 2D gaussian blur
as a two-pass 1D gaussian blur which in practices is a well approximated 2D gaussian blur while
being more computationally efficient, since 1D blurring is _O(n)_. The kernel size of the gaussian
blur is determined by the size of the CoC of a point.

```
    // vertex shader
    
    varying vec2 vUv;

    void main() {

        #include <begin_vertex>
        #include <project_vertex>

        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

    }

    // fragment shader
    #include <common>
    #define M_PI 3.1415926535897932384626433832795

    varying vec2 vUv;

    uniform sampler2D tColor;
    uniform sampler2D tDepth;
    uniform sampler2D tSignedCoC;
    uniform float focalDepth; 
    uniform float focalLength; 
    uniform float CoCPerPixel;
    uniform float minCoC;
    uniform float maxCoC;

    uniform int windowsWidth;
    uniform int windowsHeight;
    uniform float textureWidth;
    uniform float textureHeight;


    uniform float zNear; // camera clipping start
    uniform float zFar; // camera clipping end
    uniform float mNear; // camera clipping start
    uniform float mFar; // camera clipping end

    uniform bool horizontalBlur;
    uniform float depthDiffClip;
    float mean = 0.0;
    uniform float gaussianScale;

    int maxBorderBlurredPixel = 10;
    
    float linearize(float depth) {
        return -mFar * mNear / (depth * (mFar - mNear) - mFar);
    }

    float getSignedCoC(const in float normCoC){
        return (normCoC * 2.0 - 1.0) * maxCoC;
    }

    int get_pixel_radius_gaussian_blur(float CoCPerPixel, float CoC){
        return int(abs(CoC / CoCPerPixel));
    }

    float gaussian_kernel_value(int kernelIndex, float std, float mean){
        float kernelValue = float(kernelIndex * kernelIndex) / 100.0;
        float stdFloat = float(std * std);
        float x = -(kernelValue) / (2.0 * stdFloat);
        // float coefficient = (2.0 * M_PI * stdFloat);
        return exp(x); // / 2.0; // (gaussianScale + 1e-6);
    }


    vec4 gaussian_blur(float CoCPerPixel, bool horizontalBlur, vec2 vUv, \
                sampler2D tSignedCoC, sampler2D tDepth, sampler2D tColor){
        
        // vec4 col = texture2D( tColor, vUv.xy );
        vec4 col = vec4(0.0);
        float totalBlurWeight = 0.0;
        float depthValue = linearize(texture2D( tDepth, vUv ).x);
        float SignedCoC = getSignedCoC(texture2D( tSignedCoC, vUv ).x);
        
        if(abs(SignedCoC) < CoCPerPixel ){

            // return texture2D( tColor, vUv.xy );

            int kernelSize = int(5.0 * ( abs(SignedCoC)/ (2.0*CoCPerPixel)));
            float std = 0.5;
            // highp float std = float(kernelSize) * 1.0;
            // if(kernelSize == 0){
                // std = 1.0;
            // }
        
            for(int i = -kernelSize; i < kernelSize + 1; i++){
                vec2 offset = vec2(0.0);

                // prepare parameters of horizontal/vertical blur
                int halfWindowsWidth = min(windowsWidth, windowsHeight ) / 2;
                if(horizontalBlur){
                    offset = vec2( float(i) / float(halfWindowsWidth),  0.0 ) ;
                }else{
                    offset = vec2( 0.0, float(i) / float(halfWindowsWidth) ) ;
                }
                float weight = 0.0;
                weight = gaussian_kernel_value(i, std, mean)*15.0;
                // weight = gaussian_kernel_value(i, std, mean);

                
                col += (texture2D( tColor, vUv.xy + offset) * weight);
                // col = mix(col, texture2D( tColor, vUv.xy + offset),  weight);
                totalBlurWeight += weight;
            }

            col /= (totalBlurWeight);

            return col;
        }

        int maxKernelSize = int(maxCoC / CoCPerPixel);
        highp float std = 0.0;
        int kernelSize = 0;
        
        // prepare parameters of horizontal/vertical blur
        int halfWindowsWidth = min(windowsWidth, windowsHeight ) / 2;
        for(int i = -maxKernelSize; i < maxKernelSize+1; i++){


            vec2 offset = vec2(0.0);

            if(horizontalBlur){
                offset = vec2( float(i) / float(halfWindowsWidth),  0.0 ) ;
            }else{
                offset = vec2(   0.0, float(i) / float(halfWindowsWidth) ) ;
            }
            
            SignedCoC = getSignedCoC(texture2D( tSignedCoC, vUv + offset).x);
            
            kernelSize = get_pixel_radius_gaussian_blur(CoCPerPixel, SignedCoC);
            std = float(kernelSize) * 1.0;

            float ithDepthValue = linearize(texture2D( tDepth, vUv.xy + offset ).x);
            float weight = 0.0;
            
            if (abs(ithDepthValue - depthValue) < depthDiffClip){
                weight = gaussian_kernel_value(i, std, mean);
            }else{
                weight = 0.1;
            }
            col += (texture2D( tColor, vUv.xy + offset) * weight);
            totalBlurWeight += weight;

        }

        col /= (totalBlurWeight);
        return col;


    }


    void main() {
        vec4 color = gaussian_blur(CoCPerPixel, horizontalBlur, vUv, tSignedCoC, tDepth, tColor);
        color.a = 1.0;
        gl_FragColor = color;
        
    }

```




"# DoFBlurring_public" 
"# DoFBlurring_public" 
"DoFBlurring_public" 
