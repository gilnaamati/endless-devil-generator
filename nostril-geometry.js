import * as THREE from './vendor/three.module.js';
import { loft, refineProjection } from './head-surfaces.js';

const clamp = THREE.MathUtils.clamp;
const mix = THREE.MathUtils.lerp;
const up = new THREE.Vector3(0, 1, 0);
const ownOpenings = new Set(['respirator', 'filters', 'twinTubes', 'tubes', 'hose', 'trunk']);
const skullNoses = new Set(['skull', 'skullHoles', 'holes']);

function findNoseSurface(noseMeshes) {
  const bounds = new THREE.Box3();
  for (const mesh of noseMeshes) {
    mesh.updateMatrixWorld(true);
    bounds.expandByObject(mesh, true);
  }
  if (bounds.isEmpty()) return null;
  const span = bounds.getSize(new THREE.Vector3());
  const ray = new THREE.Raycaster();
  const maxRange = span.length() + .2;
  const normalMatrix = new THREE.Matrix3();
  const hits = [];
  return {
    bounds, span,
    hit(point, outward, reach = maxRange) {
      ray.set(point.clone().addScaledVector(outward, reach), outward.clone().negate());
      ray.far = reach * 2;
      hits.length = 0;
      ray.intersectObjects(noseMeshes, false, hits);
      if (!hits.length) return null;
      const {point: contact, face, object} = hits[0];
      const normal = face.normal.clone().applyNormalMatrix(normalMatrix.getNormalMatrix(object.matrixWorld));
      if (normal.dot(outward) < 0) normal.negate();
      return {point: contact.clone(), normal};
    },
  };
}

function noseSeat(surface, placement, x, separation, offset, side) {
  const {bounds, span, hit} = surface;
  const middle = bounds.getCenter(new THREE.Vector3());
  const halfGap = Math.min(Math.abs(separation) * .5, span.x * .40);
  const outward = placement === 'sides'
    ? new THREE.Vector3(side * .97, -.06, .23).normalize()
    : placement === 'base'
      ? new THREE.Vector3(side * .15, -.78, .61).normalize()
      : new THREE.Vector3(0, 0, 1);
  const y = placement === 'front' ? .43 : placement === 'base' ? .22 : .39;
  const z = placement === 'base' ? .32 : placement === 'sides' ? .55 : .8;
  // Broad settings on a narrow nose can fall outside the mesh. Look inward
  // for the nearest supported seat without changing the saved slider values.
  for (const shrink of [1, .76, .52, .28]) {
    const px = clamp(x + side * halfGap * shrink, bounds.min.x + span.x * .03, bounds.max.x - span.x * .03);
    const py = mix(middle.y, bounds.min.y + span.y * y + offset, shrink);
    const pz = bounds.min.z + span.z * z;
    const seat = hit(new THREE.Vector3(px, py, pz), outward);
    if (!seat || (placement === 'sides' && seat.normal.x * side < .23)) continue;
    seat.normal.lerp(outward, placement === 'sides' ? .74 : .55).normalize();
    return seat;
  }
  return null;
}

function axes(normal, twist) {
  const tangent = up.clone().cross(normal);
  if (tangent.lengthSq() < 1e-6) tangent.set(1, 0, 0);
  tangent.normalize().applyAxisAngle(normal, twist);
  return [tangent, normal.clone().cross(tangent).normalize()];
}

export function addNostrils(ctx) {
  const {nostrils, nose, noseMeshes, maskSurface, maskPresent, mouthOutline, mouthPadding, makeContour, asShape, ringGeometry,
    add, material, stars, value, radians, warnings} = ctx;
  if (!nostrils) return;
  const requested = nostrils.placement ?? 'base';
  const x = value(nose, 'x', 0), y = value(nose, 'y', -.05);
  const length = Math.abs(value(nose, 'length', .72));
  const spacing = value(nostrils, 'spacing', .23);
  const offset = value(nostrils, 'offset', -.08);
  const size = clamp(Math.abs(value(nostrils, 'size', .09)), .002, 2);
  const aspect = clamp(Math.abs(value(nostrils, 'aspect', .7)), .1, 4);
  const flare = clamp(value(nostrils, 'flare', .035), 0, size * .5);
  const depth = clamp(value(nostrils, 'depth', .04), 0, size * 1.5);
  const type = nostrils.type;
  const isPod = type === 'pod';
  const rounded = type === 'ball' || type === 'pod';
  const fullness = clamp(value(nostrils, 'bulb', 1), .45, 2.5);
  const openRadius = size * .47;
  const outerRadius = openRadius * (1.32 + fullness * .28) + flare * .18;
  const vertical = aspect * (isPod ? 1.62 : 1);
  const radiusX = rounded ? outerRadius : size * .5 + flare * .3;
  const radiusY = rounded ? outerRadius * vertical : size * aspect * .5 + flare * .3;
  const surface = requested !== 'face' && nose && !ownOpenings.has(nose.type) && !skullNoses.has(nose.type)
    ? findNoseSurface(noseMeshes) : null;
  const sides = [-1, 1];
  const noseSeats = surface && sides.map(side => noseSeat(surface, requested, x, spacing, offset, side));
  const placement = noseSeats && noseSeats.every(Boolean) ? requested : 'face';
  if (placement === 'face' && !maskPresent) {
    warnings.push('Face-mounted nostrils require an enabled mask shell.');
    return placement;
  }
  const rotation = radians(nose);
  const projectedFace = (px, py) => new THREE.Vector3(px, py, maskSurface(px, py));
  const faceSeat = side => {
    const dx = side * spacing * .5;
    const dy = -length * .15 - .018 + offset;
    const px = x + dx * Math.cos(rotation) - dy * Math.sin(rotation);
    let py = y + dx * Math.sin(rotation) + dy * Math.cos(rotation);
    const twist = side * radians(nostrils, 'slant', 15) + rotation;
    const halfWidth = Math.hypot(radiusX * Math.cos(twist), radiusY * Math.sin(twist));
    const halfHeight = Math.hypot(radiusX * Math.sin(twist), radiusY * Math.cos(twist));
    const nearbyMouth = mouthOutline.filter(point => Math.abs(point.x - px) <= halfWidth + mouthPadding);
    if (nearbyMouth.length) {
      const top = Math.max(...nearbyMouth.map(point => point.y)) + mouthPadding;
      const bottom = Math.min(...nearbyMouth.map(point => point.y)) - mouthPadding;
      // Keep the entire footprint clear of the mouth. An explicitly low seat can still sit below it.
      if (py + halfHeight >= bottom) py = Math.max(py, top + halfHeight + .016);
    }
    const point = projectedFace(px, py);
    const step = .004;
    const u = projectedFace(px + step, py).sub(point);
    const v = projectedFace(px, py + step).sub(point);
    return {point, normal: u.cross(v).normalize()};
  };

  for (const [index, side] of sides.entries()) {
    const {point, normal} = placement === 'face' ? faceSeat(side) : noseSeats[index];
    const [u, v] = axes(normal, side * radians(nostrils, 'slant', 15) + (placement === 'face' ? rotation : 0));
    const localPoint = (px, py) => point.clone().addScaledVector(u, px).addScaledVector(v, py);
    const onSeat = (px, py) => {
      if (placement === 'face') {
        const projected = localPoint(px, py);
        return projectedFace(projected.x, projected.y);
      }
      for (const factor of [1, .8, .6, .4, .2]) {
        const candidate = localPoint(px * factor, py * factor);
        const hit = surface.hit(candidate, normal, Math.max(.035, Math.min(.38, size * .85)));
        if (hit && hit.point.distanceTo(candidate) < Math.max(.033, size * .68)) return hit.point;
      }
      return point.clone();
    };
    const addPlaced = (geometry, mat, name) => {
      const mesh = add(geometry, mat, nostrils, name);
      if(mesh){mesh.userData.placement=placement;mesh.userData.nostrilSide=side;}
      return mesh;
    };

    if (rounded) {
      const holeAngle = Math.asin(clamp(openRadius / outerRadius, .13, .85));
      const bulge = outerRadius * (isPod ? .78 : 1);
      const bury = bulge * .32;
      const lip = Math.cos(holeAngle) * bulge - bury;
      const recess = Math.min(lip - .008, depth + size * .12);
      const bowl = loft(12, 24, (t, angle) => {
        const collar = 10 / 12;
        let radius, z;
        if (t <= collar) {
          const phi = mix(Math.PI - .002, holeAngle, t / collar);
          radius = Math.sin(phi) * outerRadius;
          z = Math.cos(phi) * bulge - bury;
        } else {
          const cavity = (t - collar) / (1 - collar);
          radius = openRadius * mix(1, .68, cavity);
          z = lip - Math.max(0, recess) * cavity;
        }
        return localPoint(Math.cos(angle) * radius, Math.sin(angle) * radius * vertical).addScaledVector(normal, z);
      });
      addPlaced(bowl, material('nose'), isPod ? 'Nostril_Hollow_Pod' : 'Nostril_Hollow_Ball');
      const interior = new THREE.CircleGeometry(openRadius * .685, 24);
      const vertices = interior.attributes.position;
      for (let i = 0; i < vertices.count; i++) {
        const world = localPoint(vertices.getX(i), vertices.getY(i) * vertical).addScaledVector(normal, lip - Math.max(0, recess) + .002);
        vertices.setXYZ(i, world.x, world.y, world.z);
      }
      interior.computeVertexNormals();
      addPlaced(interior, stars, 'Nostril_Recess_Interior');
      continue;
    }

    const shape = makeContour(type === 'slit' ? 'horizontalSlit' : type, size, size * aspect, nostrils.values);
    const project = (geometry, lift) => {
      const vertices = geometry.attributes.position;
      for (let i = 0; i < vertices.count; i++) {
        const world = onSeat(vertices.getX(i), vertices.getY(i)).addScaledVector(normal, lift + vertices.getZ(i));
        vertices.setXYZ(i, world.x, world.y, world.z);
      }
      geometry.computeVertexNormals();
      return geometry;
    };
    const aperture = refineProjection(new THREE.ShapeGeometry(asShape(shape.points)), Math.max(.012, size * .16), 3);
    addPlaced(project(aperture, .007), stars, 'Nostril_Star_Interior');
    if (flare > 0 || depth > 0) {
      const lip = ringGeometry(shape.points, Math.max(.002, flare * .57), .002 + flare * .42 + depth * .23, .86, 0);
      addPlaced(project(lip, .003), material('nose'), 'Nostril_Flare');
    }
  }
  return placement;
}
