export const MAP_STYLE_PROJECTION_VERTEX_HEADER = /* glsl */ `
uniform mat4 carmaMapStyleSceneToClip;
varying vec4 vCarmaMapStyleClip;
// LAYER LAB: scene position for the vertical height measurement
varying vec3 vCarmaLabScenePosition;
`;

export const MAP_STYLE_PROJECTION_VERTEX_BODY = /* glsl */ `
#include <project_vertex>
vCarmaMapStyleClip = carmaMapStyleSceneToClip * modelMatrix * vec4( transformed, 1.0 );
vCarmaLabScenePosition = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
`;

/**
 * LAYER LAB: reads a top-down picture for one point of a surface. Roofs and
 * ground take the colour straight below. A wall stands on the edge of the
 * area, where that colour is the street's or changes along every drawn line:
 * it takes the mean colour of the strip just inside its building instead.
 */
const LAB_PICTURE_READ_GLSL = /* glsl */ `
// Horizontal direction out of the wall in the scene (y up); its length says
// how much of a wall the surface is, zero on roofs and ground.
vec3 carmaLabWallOut( vec3 scene ) {
  // faces the viewer, so it points out of every wall one can see
  vec3 facing = cross( dFdx( scene ), dFdy( scene ) );
  float size = length( facing );
  if ( size <= 0.0 ) return vec3( 0.0 );
  facing /= size;
  float across = length( facing.xz );
  if ( across < 0.01 ) return vec3( 0.0 );
  float wall = 1.0 - smoothstep( 0.35, 0.6, abs( facing.y ) );
  return vec3( facing.x, 0.0, facing.z ) * ( wall / across );
}
vec4 carmaLabReadPicture(
  sampler2D picture, mat4 sceneToPicture, vec3 scene, vec3 wallOut
) {
  vec2 uv = ( sceneToPicture * vec4( scene, 1.0 ) ).xy;
  vec4 below = texture2D( picture, uv );
  vec2 dots = vec2( textureSize( picture, 0 ) );
  float screenStep = max( length( dFdx( uv ) * dots ), length( dFdy( uv ) * dots ) );
  float wall = length( wallOut );
  if ( wall < 0.01 ) return below;
  vec3 outward = wallOut / wall;
  // picture steps of one metre
  vec2 inward = -( sceneToPicture * vec4( outward, 0.0 ) ).xy;
  vec2 along = ( sceneToPicture * vec4( -outward.z, 0.0, outward.x, 0.0 ) ).xy;
  // each read covers about 2 m, or a screen pixel where that is more
  float level = log2( max( max( 2.0 * length( inward * dots ), screenStep ), 1.0 ) );
  vec4 inside = vec4( 0.0 );
  for ( int depth = 0; depth < 2; depth ++ ) {
    for ( int side = -1; side <= 1; side ++ ) {
      vec2 at = uv
        + inward * ( 2.0 + 1.5 * float( depth ) )
        + along * ( 2.5 * float( side ) );
      inside += textureLod( picture, at, level );
    }
  }
  return mix( below, inside / 6.0, wall );
}
// 1 well inside the picture, 0 outside, soft over its outer rim
float carmaLabPictureReach( mat4 sceneToPicture, vec3 scene ) {
  vec2 uv = ( sceneToPicture * vec4( scene, 1.0 ) ).xy;
  vec2 rim = min( uv, 1.0 - uv );
  return smoothstep( 0.0, 0.04, min( rim.x, rim.y ) );
}
// The sharp near picture where it reaches, the coarse far one beyond.
// covered: a picture holds this point
vec4 carmaLabReadPictures(
  sampler2D near, float nearEnabled, mat4 sceneToNear,
  sampler2D far, float farEnabled, mat4 sceneToFar,
  vec3 scene, out bool covered
) {
  vec3 wallOut = carmaLabWallOut( scene );
  float nearShare = nearEnabled > 0.5 ? carmaLabPictureReach( sceneToNear, scene ) : 0.0;
  bool inFar = farEnabled > 0.5 && carmaLabPictureReach( sceneToFar, scene ) > 0.0;
  covered = nearShare > 0.0 || inFar;
  if ( nearShare <= 0.0 && !inFar ) return vec4( 0.0 );
  if ( nearShare <= 0.0 ) return carmaLabReadPicture( far, sceneToFar, scene, wallOut );
  vec4 sharp = carmaLabReadPicture( near, sceneToNear, scene, wallOut );
  if ( nearShare >= 1.0 || !inFar ) return sharp;
  return mix( carmaLabReadPicture( far, sceneToFar, scene, wallOut ), sharp, nearShare );
}
`;

export const MAP_STYLE_PROJECTION_FRAGMENT_HEADER = /* glsl */ `
uniform sampler2D carmaMapStyleTexture;
uniform float carmaMapStyleEnabled;
uniform sampler2D carmaMapStyleDepthTexture;
uniform float carmaMapStyleDepthEnabled;
uniform vec2 carmaMapStyleDepthNearFar;
uniform vec2 carmaMapStyleTexelSize;
// LAYER LAB (throwaway branch): drape tunables from the lab panel
uniform float carmaLabCoverageLinear;
uniform float carmaLabGroundTolerance;
uniform float carmaLabGroundDistanceFactor;
uniform float carmaLabVertical;
uniform vec3 carmaLabEye;
uniform vec3 carmaLabUp;
uniform float carmaLabFullColour;
uniform float carmaLabFullColourShading;
uniform float carmaLabFullColourMono;
uniform float carmaLabFootDebug;
// LAYER LAB: top-down picture of the catalog layers, read at the point's own
// map position (reaches past the screen edges)
uniform sampler2D carmaLabFootTexture;
uniform float carmaLabFootEnabled;
uniform mat4 carmaLabSceneToFoot;
uniform sampler2D carmaLabFootFarTexture;
uniform float carmaLabFootFarEnabled;
uniform mat4 carmaLabSceneToFootFar;
// LAYER LAB: tab 'Glaskörper', grey mesh inside the glass bodies' footprints
uniform float carmaLabGlassGrey;
uniform float carmaLabGlassGreyBrightness;
uniform sampler2D carmaLabGlassTexture;
uniform float carmaLabGlassEnabled;
uniform mat4 carmaLabSceneToGlass;
// LAYER LAB: the footprint lookup projects scene points itself
uniform mat4 carmaMapStyleSceneToClip;
varying vec4 vCarmaMapStyleClip;
varying vec3 vCarmaLabScenePosition;
${LAB_PICTURE_READ_GLSL}
#ifdef CARMA_MAP_STYLE_OVERLAY
// Draped label picked up in map_fragment, composited after lighting.
float carmaMapStyleLabelCoverage = 0.0;
vec3 carmaMapStyleLabelColor = vec3( 0.0 );
#endif

// MapLibre packs the DEM depth (clip z / w) into RGBA8, see terrain_depth.fragment.
float carmaMapStyleUnpackDepth( vec4 packed ) {
  return dot( packed, vec4( 1.0 / 16777216.0, 1.0 / 65536.0, 1.0 / 256.0, 1.0 ) );
}

float carmaMapStyleLinearDepth( float ndcZ ) {
  float near = carmaMapStyleDepthNearFar.x;
  float far = carmaMapStyleDepthNearFar.y;
  return 2.0 * near * far / ( far + near - ndcZ * ( far - near ) );
}

// LAYER LAB: metres straight up from MapLibre's ground point on this pixel's
// view ray to the mesh pixel, positive when the mesh is above that ground.
// Both points sit on one ray from the eye, so the ground point is
// eye + ( fragment - eye ) * ( groundDistance / fragmentDistance ); the depth
// ratio cancels any unit of the linear depth.
float carmaLabHeightAboveGround( float groundDistance, float fragmentDistance ) {
  vec3 eyeToFragment = vCarmaLabScenePosition - carmaLabEye;
  return abs( dot( eyeToFragment, carmaLabUp ) )
    * ( groundDistance / max( fragmentDistance, 1e-6 ) - 1.0 );
}

float carmaLabTolerance( float groundDistance ) {
  return max(
    carmaLabGroundTolerance,
    carmaLabGroundDistanceFactor * groundDistance
  );
}

// LAYER LAB: same tolerance in metres. MapLibre's linear depth counts screen
// pixels, so the growth uses the eye-to-ground distance in scene metres.
float carmaLabVerticalTolerance( float groundDistance, float fragmentDistance ) {
  float groundMeters = length( vCarmaLabScenePosition - carmaLabEye )
    * groundDistance / max( fragmentDistance, 1e-6 );
  return max(
    carmaLabGroundTolerance,
    carmaLabGroundDistanceFactor * groundMeters
  );
}

// LAYER LAB: the ground layer pushed straight up through the mesh. A mesh
// point takes the colour MapLibre paints on the ground vertically below it,
// so a building keeps the colour of the area it stands on from any camera
// (not the ground behind it on the view ray).

// LAYER LAB debug: why the last footprint lookup failed
// 2 off screen, 4 the line down meets a hill or screen edge first
float carmaLabFootFail = 0.0;

// LAYER LAB: MapLibre's ground depth at uv; a DEM tile seam pixel has none,
// so take the nearest pixel that has (uv moves there)
float carmaLabGroundDepthNear( inout vec2 uv ) {
  float groundZ = carmaMapStyleUnpackDepth( texture2D( carmaMapStyleDepthTexture, uv ) );
  if ( groundZ > 0.0 ) return groundZ;
  vec2 texel = carmaMapStyleTexelSize;
  vec2 seamOffsets[8];
  seamOffsets[0] = vec2( 2.0, 0.0 );
  seamOffsets[1] = vec2( -2.0, 0.0 );
  seamOffsets[2] = vec2( 0.0, 2.0 );
  seamOffsets[3] = vec2( 0.0, -2.0 );
  seamOffsets[4] = vec2( 6.0, 0.0 );
  seamOffsets[5] = vec2( -6.0, 0.0 );
  seamOffsets[6] = vec2( 0.0, 6.0 );
  seamOffsets[7] = vec2( 0.0, -6.0 );
  for ( int seamIndex = 0; seamIndex < 8; seamIndex++ ) {
    vec2 candidateUv = clamp( uv + seamOffsets[seamIndex] * texel, vec2( 0.0 ), vec2( 1.0 ) );
    float candidateZ = carmaMapStyleUnpackDepth( texture2D( carmaMapStyleDepthTexture, candidateUv ) );
    if ( candidateZ > 0.0 ) {
      uv = candidateUv;
      return candidateZ;
    }
  }
  return 0.0;
}

// LAYER LAB: where a scene point sits against MapLibre's ground on its view
// ray, as ( groundDistance / pointDistance - 1 ): positive above the ground,
// negative hidden under it; times the eye distance it is metres along the
// ray. Off screen or behind the eye counts as hidden (uv.x < 0 then), no
// ground depth (sky) as above.
float carmaLabGroundGap( vec3 point, out vec2 uv ) {
  uv = vec2( -1.0 );
  vec4 clip = carmaMapStyleSceneToClip * vec4( point, 1.0 );
  if ( clip.w <= 0.0 ) return -1.0;
  vec2 screenUv = clip.xy / clip.w * 0.5 + 0.5;
  if (
    any( lessThan( screenUv, vec2( 0.0 ) ) ) ||
    any( greaterThan( screenUv, vec2( 1.0 ) ) )
  ) {
    return -1.0;
  }
  uv = screenUv;
  float groundZ = carmaLabGroundDepthNear( uv );
  if ( groundZ <= 0.0 ) return 1.0;
  return carmaMapStyleLinearDepth( groundZ )
    / max( carmaMapStyleLinearDepth( clip.z / clip.w ), 1e-6 ) - 1.0;
}

// LAYER LAB: screen uv of the ground straight below this mesh point. Halves
// the vertical line from the point down to 400 m below it until it meets
// MapLibre's ground. When a hill or the lower screen edge cuts the line
// before the ground, the last visible ground on the line stands in (nearby,
// mostly the same area). False only when the point itself is off screen.
bool carmaLabFootprintUv( out vec2 footUv ) {
  footUv = vec2( 0.0 );
  carmaLabFootFail = 0.0;
  if ( carmaMapStyleDepthEnabled < 0.5 ) return false;
  vec3 fragment = vCarmaLabScenePosition;
  vec2 uv;
  float gap = carmaLabGroundGap( fragment, uv );
  if ( gap <= 0.0 ) {
    // at or under MapLibre's ground already: the point is its own foot
    if ( uv.x < 0.0 ) { carmaLabFootFail = 2.0; return false; }
    footUv = uv;
    return true;
  }
  float above = 0.0;
  float below = -400.0;
  for ( int halving = 0; halving < 14; halving++ ) {
    float middle = 0.5 * ( above + below );
    if ( carmaLabGroundGap( fragment + carmaLabUp * middle, uv ) > 0.0 ) {
      above = middle;
    } else {
      below = middle;
    }
  }
  vec3 foot = fragment + carmaLabUp * above;
  gap = carmaLabGroundGap( foot, uv );
  if ( uv.x < 0.0 ) { carmaLabFootFail = 2.0; return false; }
  if ( abs( gap ) * length( foot - carmaLabEye ) > 3.0 ) carmaLabFootFail = 4.0;
  footUv = uv;
  return true;
}

// Whether this mesh point lies on MapLibre's ground, whose depth at the same
// pixel is groundZ.
bool carmaMapStyleLiesOnGround( float groundZ ) {
  float fragmentZ = vCarmaMapStyleClip.z / vCarmaMapStyleClip.w;
  float groundDistance = carmaMapStyleLinearDepth( groundZ );
  float fragmentDistance = carmaMapStyleLinearDepth( fragmentZ );
  // LAYER LAB: 2 m and 0.005 along the ray reproduce the shipped
  // max( 2.0, 0.005 * distance ); vertical mode compares metres straight up
  if ( carmaLabVertical > 0.5 ) {
    return abs( carmaLabHeightAboveGround( groundDistance, fragmentDistance ) )
      <= carmaLabVerticalTolerance( groundDistance, fragmentDistance );
  }
  return abs( fragmentDistance - groundDistance ) <= carmaLabTolerance( groundDistance );
}

bool carmaMapStyleMatchesReceiver( vec2 uv ) {
  if ( carmaMapStyleDepthEnabled < 0.5 ) return true;
  float groundZ = carmaMapStyleUnpackDepth( texture2D( carmaMapStyleDepthTexture, uv ) );
  if ( groundZ <= 0.0 ) return false;
  // LAYER LAB: tab 'Ebenenfarbe' colours the mesh at every height
  if ( carmaLabFullColour > 0.5 ) return true;
#ifndef CARMA_MAP_STYLE_OVERLAY
  // Terrain owns the visible surface; MapLibre only supplies its color.
  // Its independent DEM tessellation/depth must not mask that color where
  // Three uses another LOD or DSM. Keep depth-less capture gap repair below,
  // but reserve surface-depth matching for labels projected onto meshes.
  return true;
#else
  return carmaMapStyleLiesOnGround( groundZ );
#endif
}

vec4 carmaMapStyleSampleGround( vec2 uv ) {
  vec4 sampleColor = texture2D( carmaMapStyleTexture, uv );
  if ( carmaMapStyleMatchesReceiver( uv ) ) return sampleColor;

  // MapLibre terrain without skirts can leave a one-to-few-pixel gap between
  // independently tessellated DEM tiles. Fill only those depth-less pixels
  // from the nearest ground sample so the captured style cannot paint the
  // framebuffer background as a dark seam onto the continuous Three terrain.
  vec2 texel = carmaMapStyleTexelSize;
  vec2 offsets[16];
  offsets[0] = vec2( 2.0, 0.0 );
  offsets[1] = vec2( -2.0, 0.0 );
  offsets[2] = vec2( 0.0, 2.0 );
  offsets[3] = vec2( 0.0, -2.0 );
  offsets[4] = vec2( 2.0, 2.0 );
  offsets[5] = vec2( -2.0, 2.0 );
  offsets[6] = vec2( 2.0, -2.0 );
  offsets[7] = vec2( -2.0, -2.0 );
  offsets[8] = vec2( 8.0, 0.0 );
  offsets[9] = vec2( -8.0, 0.0 );
  offsets[10] = vec2( 0.0, 8.0 );
  offsets[11] = vec2( 0.0, -8.0 );
  offsets[12] = vec2( 8.0, 8.0 );
  offsets[13] = vec2( -8.0, 8.0 );
  offsets[14] = vec2( 8.0, -8.0 );
  offsets[15] = vec2( -8.0, -8.0 );
  for ( int index = 0; index < 16; index++ ) {
    vec2 candidateUv = clamp( uv + offsets[index] * texel, vec2( 0.0 ), vec2( 1.0 ) );
    if ( carmaMapStyleMatchesReceiver( candidateUv ) ) {
      return texture2D( carmaMapStyleTexture, candidateUv );
    }
  }
  return vec4( 0.0 );
}

// The screen projection paints every surface along the view ray. A label
// drawn on the DEM ground belongs only to mesh surfaces at that ground: a
// roof or facade nearer to the camera than the DEM at the same pixel stays
// clean, so the label reads as baked on the street and occluded by buildings.
bool carmaMapStyleOccludedByMesh( vec2 uv ) {
  if ( carmaMapStyleDepthEnabled < 0.5 ) return false;
  if ( carmaLabFullColour > 0.5 ) return false;
  float groundZ = carmaMapStyleUnpackDepth( texture2D( carmaMapStyleDepthTexture, uv ) );
  if ( groundZ <= 0.0 ) return false;
  float fragmentZ = vCarmaMapStyleClip.z / vCarmaMapStyleClip.w;
  float groundDistance = carmaMapStyleLinearDepth( groundZ );
  float fragmentDistance = carmaMapStyleLinearDepth( fragmentZ );
  // LAYER LAB: vertical mode cuts at the lab height straight up; along the
  // ray the lab height lifts the shipped cut-off, never lowers it
  if ( carmaLabVertical > 0.5 ) {
    return carmaLabHeightAboveGround( groundDistance, fragmentDistance )
      > carmaLabVerticalTolerance( groundDistance, fragmentDistance );
  }
  float tolerance = max(
    max( 1.5, 0.02 * groundDistance ),
    carmaLabTolerance( groundDistance )
  );
  return fragmentDistance < groundDistance - tolerance;
}

vec3 carmaMapStyleSRGBToLinear( vec3 value ) {
  return mix(
    pow( value * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ),
    value * 0.0773993808,
    vec3( lessThanEqual( value, vec3( 0.04045 ) ) )
  );
}

`;

export const MAP_STYLE_PROJECTION_FRAGMENT_OUTPUT = /* glsl */ `
#ifdef CARMA_MAP_STYLE_OVERLAY
if ( carmaMapStyleLabelCoverage > 0.0 ) {
  // Keep the surface's own light and shadow ratio (how much brighter or
  // darker lighting made the albedo) and apply it to the label color, so
  // the text stays the sun color in the light and darkens in shadow
  // without blowing out.
  const vec3 carmaLuma = vec3( 0.2126, 0.7152, 0.0722 );
  float carmaAlbedo = max( dot( diffuseColor.rgb, carmaLuma ), 1e-3 );
  float carmaLit = dot( outgoingLight, carmaLuma );
  float carmaShade = clamp( carmaLit / carmaAlbedo, 0.35, 1.0 );
  outgoingLight = mix(
    outgoingLight,
    carmaMapStyleLabelColor * carmaShade,
    carmaMapStyleLabelCoverage
  );
}
#endif
#include <opaque_fragment>
`;

export const MAP_STYLE_PROJECTION_FRAGMENT_BODY = /* glsl */ `
#include <map_fragment>
// LAYER LAB: tab 'Glaskörper', the photo inside the glass bodies turns grey
// (its own brightness times the slider), at every height, by the point's map
// position in the footprint mask
if ( carmaLabGlassGrey > 0.5 && carmaLabGlassEnabled > 0.5 ) {
  vec2 carmaLabGlassUv = ( carmaLabSceneToGlass * vec4( vCarmaLabScenePosition, 1.0 ) ).xy;
  if (
    all( greaterThanEqual( carmaLabGlassUv, vec2( 0.0 ) ) ) &&
    all( lessThanEqual( carmaLabGlassUv, vec2( 1.0 ) ) )
  ) {
    float carmaLabGlassMask = texture2D( carmaLabGlassTexture, carmaLabGlassUv ).a;
    float carmaLabGlassLuma = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
    vec3 carmaLabGlassGreyColour = vec3(
      clamp( carmaLabGlassLuma * carmaLabGlassGreyBrightness, 0.0, 1.0 )
    );
    diffuseColor.rgb = mix( diffuseColor.rgb, carmaLabGlassGreyColour, carmaLabGlassMask );
  }
}
if ( carmaMapStyleEnabled > 0.5 && vCarmaMapStyleClip.w > 0.0 ) {
  vec2 carmaMapStyleUv = vCarmaMapStyleClip.xy / vCarmaMapStyleClip.w * 0.5 + 0.5;
  if (
    all( greaterThanEqual( carmaMapStyleUv, vec2( 0.0 ) ) ) &&
    all( lessThanEqual( carmaMapStyleUv, vec2( 1.0 ) ) )
  ) {
    vec4 carmaMapStyleSample;
    if ( carmaLabFullColour > 0.5 ) {
      // LAYER LAB: tab 'Ebenenfarbe' reads the ground straight below
      bool carmaLabInPicture;
      vec4 carmaLabPicture = carmaLabReadPictures(
        carmaLabFootTexture, carmaLabFootEnabled, carmaLabSceneToFoot,
        carmaLabFootFarTexture, carmaLabFootFarEnabled, carmaLabSceneToFootFar,
        vCarmaLabScenePosition, carmaLabInPicture
      );
      vec2 carmaLabFootUv;
      carmaLabFootFail = 0.0;
      if ( carmaLabInPicture ) {
        carmaMapStyleSample = carmaLabPicture;
      } else {
        carmaMapStyleSample = carmaLabFootprintUv( carmaLabFootUv )
          ? texture2D( carmaMapStyleTexture, carmaLabFootUv )
          : vec4( 0.0 );
      }
      if ( carmaLabFootDebug > 0.5 && !carmaLabInPicture ) {
        // outside the picture: cyan screen search, blue stand-in, magenta off screen
        if ( carmaLabFootFail < 0.5 ) carmaLabFootFail = 3.0;
      }
      if ( carmaLabFootDebug > 0.5 && carmaLabFootFail > 0.5 ) {
        // magenta off screen, blue stand-in ground, cyan screen search
        carmaMapStyleSample = carmaLabFootFail > 3.5 ? vec4( 0.0, 0.0, 1.0, 1.0 )
          : carmaLabFootFail > 2.5 ? vec4( 0.0, 1.0, 1.0, 1.0 )
          : vec4( 1.0, 0.0, 1.0, 1.0 );
      }
    } else {
      carmaMapStyleSample = carmaMapStyleSampleGround( carmaMapStyleUv );
    }
#ifdef CARMA_MAP_STYLE_OVERLAY
    // MapLibre leaves premultiplied color in the framebuffer. Straighten it,
    // linearize and composite it over the receiver's own texture so a
    // label-only capture keeps the mesh texture visible in between.
    if ( carmaMapStyleSample.a > 0.0 && !carmaMapStyleOccludedByMesh( carmaMapStyleUv ) ) {
      vec3 carmaMapStyleStraight = carmaMapStyleSRGBToLinear(
        clamp( carmaMapStyleSample.rgb / carmaMapStyleSample.a, 0.0, 1.0 )
      );
      // Glyph and halo bodies land at full coverage; only the antialiased
      // rim keeps a partial blend, so the draped text reads solid. The color
      // is applied after lighting (see the opaque stage below): fed in as
      // albedo it would clip to white under direct sun.
      // LAYER LAB: linear keeps an authored fill-opacity (the curve drops
      // fills under 0.2 and turns 0.5 nearly solid); opaque glyph bodies
      // stay at full coverage either way
      carmaMapStyleLabelCoverage = mix(
        smoothstep( 0.15, 0.55, carmaMapStyleSample.a ),
        carmaMapStyleSample.a,
        carmaLabCoverageLinear
      );
      carmaMapStyleLabelColor = carmaMapStyleStraight;
      if ( carmaLabFullColour > 0.5 ) {
        // LAYER LAB: layer colour at the layer's own opacity, at every
        // height; the colour keeps the photo's light and shadow (0.25 ~
        // mean linear brightness of the photo)
        carmaMapStyleLabelCoverage = carmaMapStyleSample.a;
        float carmaLabPhotoLuma = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
        carmaMapStyleLabelColor *= mix(
          1.0,
          clamp( carmaLabPhotoLuma / 0.25, 0.0, 2.0 ),
          carmaLabFullColourShading
        );
        // LAYER LAB: button 'Monochrom', the photo turns grey wherever a
        // layer paints, before the layer colour goes on top; soft over the
        // antialiased rim, unpainted mesh keeps its photo colours
        diffuseColor.rgb = mix(
          diffuseColor.rgb,
          vec3( carmaLabPhotoLuma ),
          carmaLabFullColourMono * clamp( carmaMapStyleSample.a / 0.05, 0.0, 1.0 )
        );
      }
    }
    // LAYER LAB: the layer colour comes from the top-down picture, which holds
    // areas only. Street names, symbols and line layers come from the screen
    // and go on the ground on top of it, wherever the screen is more opaque
    // than the picture; an area alone is equally opaque in both.
    if ( carmaLabFullColour > 0.5 && carmaMapStyleDepthEnabled > 0.5 ) {
      vec4 carmaLabDrawn = texture2D( carmaMapStyleTexture, carmaMapStyleUv );
      float carmaLabOnTop = smoothstep(
        0.1, 0.4, carmaLabDrawn.a - carmaMapStyleSample.a
      );
      float carmaLabGroundZ = carmaMapStyleUnpackDepth(
        texture2D( carmaMapStyleDepthTexture, carmaMapStyleUv )
      );
      if (
        carmaLabOnTop > 0.0 && carmaLabGroundZ > 0.0 &&
        carmaMapStyleLiesOnGround( carmaLabGroundZ )
      ) {
        vec3 carmaLabDrawnColor = carmaMapStyleSRGBToLinear(
          clamp( carmaLabDrawn.rgb / carmaLabDrawn.a, 0.0, 1.0 )
        );
        carmaMapStyleLabelColor = carmaMapStyleSample.a > 0.0
          ? mix( carmaMapStyleLabelColor, carmaLabDrawnColor, carmaLabOnTop )
          : carmaLabDrawnColor;
        carmaMapStyleLabelCoverage = mix(
          carmaMapStyleLabelCoverage, carmaLabDrawn.a, carmaLabOnTop
        );
      }
    }
#else
    if ( carmaMapStyleSample.a > 0.0 ) {
      diffuseColor.rgb = carmaMapStyleSRGBToLinear(
        carmaMapStyleSample.rgb
      );
      diffuseColor.a = 1.0;
    }
#endif
  }
}
`;

/**
 * LAYER LAB (throwaway branch): Einfärbung and Glaskörper "Gebäude grau" on
 * tiles that stand on the ground (LoD2), compiled into their shader from the
 * first frame (three-tiles-runtime-projection). Runs on the albedo before
 * lighting; vProjWorld is the scene position the projection patch passes.
 * The colour comes from the top-down catalog picture below the surface: the
 * finest one that reaches there of the foreground, near and far pictures.
 */
export const LAB_BUILDING_FRAGMENT_HEADER = /* glsl */ `
uniform float carmaLabBFullColour;
uniform float carmaLabBFullColourShading;
uniform float carmaLabBFullColourMono;
uniform sampler2D carmaLabBFootTexture;
uniform float carmaLabBFootEnabled;
uniform mat4 carmaLabBSceneToFoot;
uniform sampler2D carmaLabBFootFarTexture;
uniform float carmaLabBFootFarEnabled;
uniform mat4 carmaLabBSceneToFootFar;
uniform sampler2D carmaLabBFootFrontTexture;
uniform float carmaLabBFootFrontEnabled;
uniform mat4 carmaLabBSceneToFootFront;
uniform float carmaLabBGlassGrey;
uniform float carmaLabBGlassGreyBrightness;
uniform sampler2D carmaLabBGlassTexture;
uniform float carmaLabBGlassEnabled;
uniform mat4 carmaLabBSceneToGlass;
${LAB_PICTURE_READ_GLSL}
bool carmaLabBInPicture( vec2 uv ) {
  return all( greaterThanEqual( uv, vec2( 0.0 ) ) ) && all( lessThanEqual( uv, vec2( 1.0 ) ) );
}
vec3 carmaLabBToLinear( vec3 value ) {
  return mix(
    pow( value * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ),
    value * 0.0773993808,
    vec3( lessThanEqual( value, vec3( 0.04045 ) ) )
  );
}
`;

export const LAB_BUILDING_FRAGMENT_BODY = /* glsl */ `
{
  const vec3 carmaLabBLuma = vec3( 0.2126, 0.7152, 0.0722 );
  vec4 carmaLabBScene = vec4( vProjWorld, 1.0 );
  if ( carmaLabBGlassGrey > 0.5 && carmaLabBGlassEnabled > 0.5 ) {
    vec2 carmaLabBGlassUv = ( carmaLabBSceneToGlass * carmaLabBScene ).xy;
    if ( carmaLabBInPicture( carmaLabBGlassUv ) ) {
      float carmaLabBMask = texture2D( carmaLabBGlassTexture, carmaLabBGlassUv ).a;
      float carmaLabBGrey = dot( diffuseColor.rgb, carmaLabBLuma );
      diffuseColor.rgb = mix(
        diffuseColor.rgb,
        vec3( clamp( carmaLabBGrey * carmaLabBGlassGreyBrightness, 0.0, 1.0 ) ),
        carmaLabBMask
      );
    }
  }
  if ( carmaLabBFullColour > 0.5 ) {
    float carmaLabBFrontShare = carmaLabBFootFrontEnabled > 0.5
      ? carmaLabPictureReach( carmaLabBSceneToFootFront, vProjWorld ) : 0.0;
    vec4 carmaLabBPaint = vec4( 0.0 );
    bool carmaLabBCovered = false;
    if ( carmaLabBFrontShare < 1.0 ) {
      carmaLabBPaint = carmaLabReadPictures(
        carmaLabBFootTexture, carmaLabBFootEnabled, carmaLabBSceneToFoot,
        carmaLabBFootFarTexture, carmaLabBFootFarEnabled, carmaLabBSceneToFootFar,
        vProjWorld, carmaLabBCovered
      );
    }
    if ( carmaLabBFrontShare > 0.0 ) {
      carmaLabBPaint = mix(
        carmaLabBPaint,
        carmaLabReadPicture(
          carmaLabBFootFrontTexture, carmaLabBSceneToFootFront, vProjWorld,
          carmaLabWallOut( vProjWorld )
        ),
        carmaLabBCovered ? carmaLabBFrontShare : 1.0
      );
    }
    if ( carmaLabBPaint.a > 0.0 ) {
      // the pictures hold premultiplied sRGB, like MapLibre's canvas
      vec3 carmaLabBColour = carmaLabBToLinear(
        clamp( carmaLabBPaint.rgb / carmaLabBPaint.a, 0.0, 1.0 )
      );
      float carmaLabBOwn = dot( diffuseColor.rgb, carmaLabBLuma );
      // the building's own light and shade, measured against mid grey
      carmaLabBColour *= mix(
        1.0,
        clamp( carmaLabBOwn / 0.5, 0.0, 2.0 ),
        carmaLabBFullColourShading
      );
      diffuseColor.rgb = mix(
        diffuseColor.rgb,
        vec3( carmaLabBOwn ),
        carmaLabBFullColourMono * clamp( carmaLabBPaint.a / 0.05, 0.0, 1.0 )
      );
      diffuseColor.rgb = mix( diffuseColor.rgb, carmaLabBColour, carmaLabBPaint.a );
    }
  }
}
`;

/**
 * Add a stable screen projection of MapLibre's preceding ground pass to a
 * terrain material. The projected color enters before Lambert lighting, so
 * terrain and the style draped onto it receive the same Three.js shadows.
 */
