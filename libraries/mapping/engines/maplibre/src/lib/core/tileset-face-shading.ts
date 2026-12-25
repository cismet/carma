/**
 * Shading for a tileset whose materials are plain colours. The shared scene
 * only has an ambient light, so without the shadow simulation every face of
 * such a model comes out in the same tone and a building is a flat patch. This
 * tells the faces apart the way a hillshade does, by a fixed light from the
 * north-west, and can paint roofs and walls in colours of the host's choice.
 */
export type TilesetFaceShading = {
  /** 0 to 1, how far the faces differ in brightness. Default 1. */
  strength?: number;
  /** Colour of every face that is not a wall, any CSS colour. */
  roofColor?: string;
  /** Colour of the walls, any CSS colour. */
  wallColor?: string;
};

export const TILESET_FACE_SHADING_DEFAULT_STRENGTH = 1;

export const TILESET_FACE_SHADING_FRAGMENT_PARS_GLSL = /* glsl */ `
uniform float uFaceShadingStrength;
uniform vec4 uFaceShadingRoof;
uniform vec4 uFaceShadingWall;
`;

/**
 * Works on the albedo. The scene has x to the east, y up and z to the south;
 * the cross product of the position's screen derivatives faces the viewer
 * there, so neither normals nor a consistent winding are asked of the data.
 */
export const TILESET_FACE_SHADING_FRAGMENT_GLSL = /* glsl */ `
{
  vec3 faceNormal = cross( dFdx( vProjWorld ), dFdy( vProjWorld ) );
  float faceNormalLength = length( faceNormal );
  if ( faceNormalLength > 0.0 ) {
    faceNormal /= faceNormalLength;
    vec4 facePaint = abs( faceNormal.y ) < 0.2 ? uFaceShadingWall : uFaceShadingRoof;
    diffuseColor.rgb = mix( diffuseColor.rgb, facePaint.rgb, facePaint.a );
    float faceLight = dot( faceNormal, vec3( -0.55, 0.7071, -0.4445 ) );
    diffuseColor.rgb *= mix( 1.0, clamp( 0.62 + 0.62 * faceLight, 0.3, 1.2 ), uFaceShadingStrength );
  }
}
`;

/** The world position with the place of each copy of a repeated model in it. */
export const TILESET_FACE_SHADING_WORLD_POSITION_GLSL = /* glsl */ `
#ifdef USE_INSTANCING
vProjWorld = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
#else
vProjWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
#endif
`;
