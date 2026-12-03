// A soft, warm environment map for glossy tiles and chrome: a cream ceiling with a few dim light
// panels, a peach horizon and a teal floor. Much gentler than a studio environment, so wet floors
// shine without blowing out.
import {
  BackSide,
  BoxGeometry,
  Color,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  PMREMGenerator,
  Scene,
  SphereGeometry,
} from 'three';

export function makeEnvironment(renderer) {
  const scene = new Scene();
  const geo = new SphereGeometry(10, 32, 16);
  const pos = geo.attributes.position;
  const colors = [];
  const top = new Color(0.95, 0.88, 0.78);
  const mid = new Color(0.75, 0.6, 0.45);
  const low = new Color(0.36, 0.34, 0.29);
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 10;
    if (y > 0) c.copy(mid).lerp(top, Math.pow(y, 0.6));
    else c.copy(mid).lerp(low, Math.pow(-y, 0.5));
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3));
  scene.add(new Mesh(geo, new MeshBasicMaterial({ vertexColors: true, side: BackSide })));

  const panelMat = new MeshBasicMaterial({ color: new Color(2.2, 2.0, 1.7) });
  for (const [x, z] of [
    [0, 0],
    [4, 3],
    [-4, 3],
    [4, -3],
    [-4, -3],
  ]) {
    const p = new Mesh(new BoxGeometry(1.6, 0.1, 0.8), panelMat);
    p.position.set(x, 7, z);
    scene.add(p);
  }

  const pmrem = new PMREMGenerator(renderer);
  const tex = pmrem.fromScene(scene, 0.02).texture;
  pmrem.dispose();
  return tex;
}
