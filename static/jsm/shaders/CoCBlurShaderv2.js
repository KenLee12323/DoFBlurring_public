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

		// 'focalDepth': { value: 1.0 },
		'focalLength': { value: 24.0 },
		// 'fstop': { value: 0.9 },

		'tColor': { value: null },
		'tDepth': { value: null },
		'tSignedCoC': { value: null },
		
		'CoCPerPixel': {value: 2.0}, 
		'minCoC': {value: -30.0}, 
		'maxCoC': {value: 30.0}, 
		// 'fnear': { value: 0.4},
		// 'ffar': { value: 50.0},
		'depthDiffClip': { value: 10.0},
		'horizontalBlur': { value: true},
		'gaussianScale': {value: 2.0},

		'zNear': { value: 0.1 },
		'zFar': { value: 100 },

		// 'focusCoords': { value: new Vector2() }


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
		// uniform float focalDepth;  //focal distance value in meters, but you may use autofocus option below
		uniform float focalLength; //focal length in mm
		// uniform float fstop; //f-stop value
		uniform float CoCPerPixel;
		uniform float minCoC;
		uniform float maxCoC;

		uniform int windowsWidth;
		uniform int windowsHeight;
		uniform float textureWidth;
		uniform float textureHeight;

		/*
		make sure that these two values are the same for your camera, otherwise distances will be wrong.
		*/

		uniform float zNear; // camera clipping start
		uniform float zFar; // camera clipping end

		//------------------------------------------
		//user variables
		uniform bool horizontalBlur;
		uniform float depthDiffClip;
		float mean = 0.0;
		uniform float gaussianScale;

		int maxBorderBlurredPixel = 10;
		
		float getViewZ( const in float depth ) {
			// return perspectiveDepthToViewZ( depth, zNear, zFar );
			return depth * ((zFar - zNear) + 1e-6) + zNear;
		}

		//function to get linearized depth
		float getDepth(float depth){
			float d = (2.0 * zNear) / (zFar + zNear - depth * (zFar - zNear));
			return d;
		}


		float linearize(float depth) {
			return -zFar * zNear / (depth * (zFar - zNear) - zFar);
		}

		float getSignedCoC(const in float SignedCoC){
			// return SignedCoC * ((maxCoC - minCoC) + 1e-6) + minCoC;
			
			// float d = (2.0 * minCoC) / (maxCoC + minCoC - SignedCoC * (maxCoC - minCoC));
			// return d;
			return -maxCoC * minCoC / (SignedCoC * (maxCoC - minCoC) - maxCoC);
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
			
			vec4 col = texture2D( tColor, vUv.xy );
			// return col;
			float totalBlurWeight = 0.0;
			float depthValue = linearize(texture2D( tDepth, vUv ).x);
			float SignedCoC = getSignedCoC(texture2D( tSignedCoC, vUv ).x);
			
			if(abs(SignedCoC) < CoCPerPixel){
				return col;
			}

			int kernelSize = get_pixel_radius_gaussian_blur(CoCPerPixel, SignedCoC);
			

			highp float std = float(kernelSize) * 1.0;
			
			
			for(int i = -kernelSize; i < kernelSize + 1; i++){
				vec2 offset = vec2(0.0);

				// prepare parameters of horizontal/vertical blur
				if(horizontalBlur){
					int halfWindowsWidth = windowsWidth / 2;
					offset = vec2( float(i) / float(halfWindowsWidth),  0.0 ) ;
				}else{
					int halfWindowsHeight = windowsHeight / 2;
					offset = vec2(  0.0, float(i) /      float(halfWindowsHeight) );
				}
				
				float ithDepthValue = linearize(texture2D( tDepth, vUv.xy + offset ).x);
				float weight = 0.0;
				
				if (abs(ithDepthValue - depthValue) < depthDiffClip){
					weight = gaussian_kernel_value(i, std, mean);
				}else{
					weight = 0.01;
				}
				
				if( ithDepthValue < depthValue ){
					// near blur object
					weight += 1.0;
				}
				col += (texture2D( tColor, vUv.xy + offset) * weight);
				totalBlurWeight += weight;
			}

			col /= (totalBlurWeight);
			// col /= gaussianScale;
			// col /= float(kernelSize);
			// col.a = 1.0;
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
			
			// float clippedDepth = vViewZDepth;

			// if(clippedDepth < mNear){
			// 	clippedDepth = mNear;
			// }
			// if(clippedDepth > mFar){
			// 	clippedDepth = mFar;
			// }
			
			// clippedDepth = (clippedDepth - mNear) / ((mFar - mNear) + 1e-6);
			// gl_FragColor = vec4( vec3( clippedDepth ), 1.0 );
			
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
		'minCoC': {value: -30.0},
		'maxCoC': {value: 30.0},
		'mNear': { value: 1.0 },
		'mFar': { value: 1000.0 },
		'tDepth': {value: null}

	},

	vertexShader: /* glsl */`

		// varying float vViewZDepth;

		void main() {

			// #include <begin_vertex>
			// #include <project_vertex>

			// vViewZDepth = -mvPosition.z;
			
			#include <begin_vertex>
			#include <project_vertex>

			vUv = uv;
			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

		}`,

	fragmentShader: /* glsl */`

		uniform float aperture;
		// uniform float fstop;
		// uniform float depthFocus;
		uniform float focalLength;
		uniform float focusDistance;
		uniform float imgDistance;
		uniform float mNear;
		uniform float mFar;
		uniform float minCoC;
		uniform float maxCoC;

		uniform sample2D tDepth;

		// varying float vViewZDepth;

		//function to get linearized depth
		// float getDepth(float depth){
		// 	float d = (2.0 * mNear) / (mFar + mNear - depth * (mFar - mNear));
		// 	return d;
		// }

		float linearize(float depth) {
			return -mFar * mNear / (depth * (mFar - mNear) - mFar);
		}

		void main() {
			// Vaperture = focalLength / fstop; 
			float vViewZDepth = linearize(texture2D(tDepth,vUv.xy).x);

			// float SignedCoC = aperture * abs(focalLength / (vViewZDepth - focalLength)) * abs(1.0 - (vViewZDepth/ imgDistance))

			float SignedCoC = aperture * (focalLength *(focusDistance - vViewZDepth)) / (vViewZDepth * (focusDistance - focalLength) );

			SignedCoC = abs(SignedCoC);
			// if(SignedCoC < minCoC){
			// 	SignedCoC = minCoC;
			// }
			// if(SignedCoC > maxCoC){
			// 	SignedCoC = maxCoC;
			// }
			
			// SignedCoC = (SignedCoC - minCoC) / ((maxCoC - minCoC) + 1e-6);
			// gl_FragColor = vec4( vec3( SignedCoC ), 1.0 );

			
			float color = 1.0 - smoothstep( minCoC, maxCoC, SignedCoC );
			gl_FragColor = vec4( vec3( color ), 1.0 );
		}`

};

			

export { CoCBlurShader, CoCDepthShader, CoCSignCoCShader };
