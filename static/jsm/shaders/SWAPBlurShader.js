import {
	Vector2
} from '../../../build/three.module.js';

/**
 * Depth-of-field shader with CoC
 * 
 * 
 *
 * 
 */
const CoCBlurShader = {

	uniforms: {

		'textureWidth': { value: 1.0 },
		'textureHeight': { value: 1.0 },
		'windowsWidth': { value: 1.0 },
		'windowsHeight': { value: 1.0},
		'focalLength': { value: 24.0 },

		'tColor': { value: null },
		'tDepth': { value: null },
		'tSignedCoC': { value: null },
		
		'CoCPerPixel': {value: 2.0}, 
		'minCoC': {value: -30.0}, 
		'maxCoC': {value: 30.0}, 
		'depthDiffClip': { value: 10.0},
		'horizontalBlur': { value: true},
		'gaussianScale': {value: 2.0},

		'focalDepth': {value: 16.0},

		'zNear': { value: 0.1 },
		'zFar': { value: 100 },

		'mNear': { value: 0.1 },
		'mFar': { value: 100 },


	},

	vertexShader: /* glsl */`

		varying vec2 vUv;

		void main() {

			#include <begin_vertex>
			#include <project_vertex>

			vUv = uv;
			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

		}`,

	fragmentShader: /* glsl */`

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
			

			// a simple proposed scheme to smooth out the
			// transition between the CoC blurred region
			// and the focused region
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
				
				weight = gaussian_kernel_value(i, std, mean);

				// a simple scheme to reduce the contribution of far away object
				if (abs(ithDepthValue - depthValue) < depthDiffClip){
					weight = gaussian_kernel_value(i, std, mean);
				}else{
					weight = 0.1;
					// if(abs(i) < 5){
					// 	weight = 10.0;
					// }else if(abs(i) < 10){
					// 	weight = 2.0;
					// }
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
			
		}`

};

const CoCDepthShader = {

	uniforms: {

		'mNear': { value: 1.0 },
		'mFar': { value: 1000.0 },

	},

	vertexShader: /* glsl */`

		varying float vViewZDepth;

		void main() {

			#include <begin_vertex>
			#include <project_vertex>

			vViewZDepth = -mvPosition.z;

		}`,

	fragmentShader: /* glsl */`

		uniform float mNear;
		uniform float mFar;

		varying float vViewZDepth;

		void main() {
			
			float color = 1.0 - smoothstep( mNear, mFar, vViewZDepth );
			gl_FragColor = vec4( vec3( color ), 1.0 );


		}`

};


const CoCSignCoCShader = {

	uniforms: {

		'aperture': { value: 1.0},
		'focalLength': {value: 1.0},
		'focusDistance': { value: 5.0},
		'imgDistance': { value: 2.0},
		// 'minCoC': {value: -30.0},
		'maxCoC': {value: 30.0},
		// 'mNear': { value: 1.0 },
		// 'mFar': { value: 1000.0 },
		// 'tDepth': {value: null},
		'scale': { value: 1.0 }

	},

	vertexShader: /* glsl */`

		varying float vViewZDepth;
		void main() {

			#include <begin_vertex>
			#include <project_vertex>

			vViewZDepth = -mvPosition.z;
			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

		}`,

	fragmentShader: /* glsl */`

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
		}`

};

			

export { CoCBlurShader, CoCDepthShader, CoCSignCoCShader };
