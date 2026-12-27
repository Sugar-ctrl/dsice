/*
 * v2.6 — tiny local-lighting helper shared by both 3D stages.
 * Pivot / pendant fixtures use cone SpotLights with a wide, soft penumbra;
 * the broad room-wash lights are gone. Soft additive light pools (see each
 * scene) carry the area-light feel without r128's very expensive LTC shader.
 */
(function () {
  'use strict';
  function spot(scene, o) {
    const light = new THREE.SpotLight(o.color, o.intensity, o.distance, o.angle, o.penumbra, o.decay);
    light.position.set(o.position[0], o.position[1], o.position[2]);
    light.target.position.set(o.target[0], o.target[1], o.target[2]);
    if (o.name) light.name = o.name;
    scene.add(light);
    scene.add(light.target);
    return light;
  }
  let poolTexture = null;
  function getPoolTexture() {
    if (poolTexture) return poolTexture;
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, 'rgba(255,255,255,.95)');
    g.addColorStop(.28, 'rgba(255,255,255,.64)');
    g.addColorStop(.6, 'rgba(255,255,255,.2)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
    poolTexture = new THREE.CanvasTexture(c);
    poolTexture.encoding = THREE.sRGBEncoding;
    return poolTexture;
  }
  // Soft additive deck decal used as the visible spill of a local area light.
  function pool(scene, o) {
    const mesh = new THREE.Mesh(new THREE.PlaneBufferGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: getPoolTexture(), color: o.color, transparent: true, opacity: o.opacity,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));
    if (!o.vertical) mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(o.x, o.y, o.z);
    mesh.scale.set(o.w, o.d, 1);
    mesh.renderOrder = o.renderOrder || 0;
    mesh.name = o.name || 'LIGHT_POOL';
    if (o.layer != null) mesh.layers.set(o.layer);
    scene.add(mesh);
    return mesh;
  }
  window.ShotLight = { spot, pool };
})();
