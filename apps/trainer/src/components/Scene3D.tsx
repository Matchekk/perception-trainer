import { Line, Sky } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Component, Suspense, useMemo, useRef } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import * as THREE from 'three';
import type { AppScenario, FootballAction, SceneActor } from '../domain';

type ScenePhase = 'briefing' | 'observe' | 'scan' | 'memory' | 'decision' | 'feedback';

interface Scene3DProps {
  scenario: AppScenario;
  phase: ScenePhase;
  yaw: number;
  progress: number;
  action?: FootballAction | 'timeout';
  reducedMotion: boolean;
}

class SceneErrorBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('3D scene failed', error, info);
  }

  render() {
    if (this.state.failed) return this.props.fallback;
    return this.props.children;
  }
}

function Tactical2DFallback({ scenario, phase, progress }: Scene3DProps) {
  const point = (position: readonly [number, number]) => ({
    x: THREE.MathUtils.clamp(50 + position[0] * 3, 7, 93),
    y: THREE.MathUtils.clamp(66 - position[1] * 2.5, 7, 93),
  });
  const actors = phase === 'memory' ? [] : scenario.actors;
  const ballFlight = phase === 'observe' || phase === 'scan' || phase === 'memory'
    ? THREE.MathUtils.clamp(progress, 0, 1)
    : phase === 'decision' || phase === 'feedback' ? 1 : 0;

  return (
    <div className="scene-fallback" role="status">
      <strong>Taktische 2D-Ansicht</strong>
      <svg viewBox="0 0 100 100" role="img" aria-label={`Taktische Ansicht: ${scenario.title}`} style={{ width: 'min(76vw, 620px)', maxHeight: '68vh' }}>
        <rect x="2" y="2" width="96" height="96" rx="4" fill="#123c27" stroke="#8bd676" strokeWidth="1" />
        <line x1="2" y1="50" x2="98" y2="50" stroke="#8bd676" strokeWidth=".6" />
        <circle cx="50" cy="50" r="12" fill="none" stroke="#8bd676" strokeWidth=".6" />
        <circle cx="50" cy="70" r="4" fill="#b8f24a" stroke="#07100d" strokeWidth="1.5" />
        <text x="50" y="70" textAnchor="middle" dominantBaseline="central" fill="#07100d" fontSize="3.2" fontWeight="800">DU</text>
        {actors.map((actor) => {
          const position = (phase === 'decision' || phase === 'feedback') && actor.target ? actor.target : actor.position;
          const { x, y } = point(position);
          return (
            <g key={actor.id}>
              {actor.relevant && <circle cx={x} cy={y} r="5" fill="none" stroke="#f4ffba" strokeWidth="1" />}
              <circle cx={x} cy={y} r="3.6" fill={actor.team === 'home' ? '#dfffa4' : '#ff6a78'} stroke="#07100d" strokeWidth="1" />
              <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fill="#07100d" fontSize="3.2" fontWeight="800">{actor.shirt}</text>
            </g>
          );
        })}
        <circle cx="50" cy={92 - ballFlight * 25} r="2" fill="#fff" stroke="#07100d" strokeWidth=".8" />
      </svg>
      <span>3D ist nicht verfügbar. Timing und Aktionen bleiben unverändert.</span>
    </div>
  );
}

function CameraRig({ yaw, reducedMotion }: { yaw: number; reducedMotion: boolean }) {
  const { camera } = useThree();
  const currentYaw = useRef(0);
  useFrame((_, delta) => {
    const target = THREE.MathUtils.degToRad(yaw);
    currentYaw.current = reducedMotion ? target : THREE.MathUtils.damp(currentYaw.current, target, 9, delta);
    camera.position.set(0, 1.72, 6.2);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = currentYaw.current;
    camera.rotation.x = -0.045;
  });
  return null;
}

function Pitch() {
  const lineColor = '#8bd676';
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.04, -5]} receiveShadow>
        <planeGeometry args={[36, 48]} />
        <meshStandardMaterial color="#123c27" roughness={0.92} />
      </mesh>
      {[-12, -6, 0, 6, 12].map((x) => (
        <mesh key={x} rotation-x={-Math.PI / 2} position={[x, -0.025, -5]}>
          <planeGeometry args={[6, 48]} />
          <meshStandardMaterial color={x % 12 === 0 ? '#16472d' : '#194e32'} roughness={1} />
        </mesh>
      ))}
      <Line points={[[-18, 0.02, 19], [18, 0.02, 19], [18, 0.02, -29], [-18, 0.02, -29], [-18, 0.02, 19]]} color={lineColor} lineWidth={1.2} />
      <Line points={[[-18, 0.02, -5], [18, 0.02, -5]]} color={lineColor} lineWidth={1} />
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.018, -5]}>
        <ringGeometry args={[3.95, 4.03, 64]} />
        <meshBasicMaterial color={lineColor} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.02, -5]}>
        <circleGeometry args={[0.1, 24]} />
        <meshBasicMaterial color={lineColor} />
      </mesh>
      <Stands />
    </group>
  );
}

function Stands() {
  return (
    <group>
      {[-22, 22].map((x) => (
        <mesh key={x} position={[x, 3, -5]}>
          <boxGeometry args={[6, 8, 52]} />
          <meshStandardMaterial color="#101a18" roughness={0.85} />
        </mesh>
      ))}
      {[-33, 23].map((z) => (
        <mesh key={z} position={[0, 3, z]}>
          <boxGeometry args={[50, 8, 6]} />
          <meshStandardMaterial color="#0e1715" roughness={0.9} />
        </mesh>
      ))}
      {Array.from({ length: 18 }, (_, i) => (
        <pointLight key={i} position={[-17 + i * 2, 8.5, -28]} color={i % 3 === 0 ? '#b8f24a' : '#dce8ff'} intensity={1.2} distance={22} />
      ))}
    </group>
  );
}

function Footballer({ actor, phase, reducedMotion }: { actor: SceneActor; phase: ScenePhase; reducedMotion: boolean }) {
  const group = useRef<THREE.Group>(null);
  const base = useMemo(() => new THREE.Vector3(actor.position[0], 0, actor.position[1]), [actor.position]);
  const target = useMemo(() => new THREE.Vector3(actor.target?.[0] ?? actor.position[0], 0, actor.target?.[1] ?? actor.position[1]), [actor.position, actor.target]);
  const color = actor.team === 'home' ? '#dfffa4' : '#ff6a78';
  const shorts = actor.team === 'home' ? '#18261d' : '#32151a';

  useFrame((_, delta) => {
    if (!group.current) return;
    const shouldMove = phase === 'decision' || phase === 'feedback';
    const destination = shouldMove ? target : base;
    const speed = reducedMotion ? 18 : 2.8;
    group.current.position.lerp(destination, Math.min(1, delta * speed));
    if (!reducedMotion) group.current.rotation.z = Math.sin(performance.now() / 180) * 0.018;
  });

  return (
    <group ref={group} position={base.toArray()}>
      <mesh position={[0, 1.25, 0]} castShadow>
        <capsuleGeometry args={[0.34, 0.68, 6, 12]} />
        <meshStandardMaterial color={color} roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.72, 0]} castShadow>
        <capsuleGeometry args={[0.3, 0.28, 5, 10]} />
        <meshStandardMaterial color={shorts} roughness={0.8} />
      </mesh>
      <mesh position={[0, 1.92, 0]} castShadow>
        <sphereGeometry args={[0.24, 16, 16]} />
        <meshStandardMaterial color="#b87f5c" roughness={0.85} />
      </mesh>
      {actor.relevant && (
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.025, 0]}>
          <ringGeometry args={[0.54, 0.62, 32]} />
          <meshBasicMaterial color={actor.team === 'home' ? '#b8f24a' : '#ff7181'} transparent opacity={0.7} />
        </mesh>
      )}
    </group>
  );
}

function Ball({ phase, progress, action }: { phase: ScenePhase; progress: number; action?: FootballAction | 'timeout' }) {
  const ball = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (!ball.current) return;
    const flight = phase === 'observe' || phase === 'scan' || phase === 'memory' ? THREE.MathUtils.clamp(progress, 0, 1) : phase === 'decision' || phase === 'feedback' ? 1 : 0;
    let x = 0;
    let z = -12 + flight * 17.1;
    let y = 0.24 + Math.sin(flight * Math.PI) * 0.32;
    if (phase === 'feedback' && action && action !== 'timeout') {
      const out = THREE.MathUtils.clamp(progress, 0, 1);
      const direction = action.includes('left') ? -1 : action.includes('right') ? 1 : 0;
      x = direction * out * 7;
      z = 5.1 - out * (action === 'bounce' ? 8 : 3);
      y = 0.24 + Math.sin(out * Math.PI) * 0.4;
    }
    ball.current.position.set(x, y, z);
    ball.current.rotation.x += 0.025;
    ball.current.rotation.z += 0.02;
  });
  return (
    <mesh ref={ball} castShadow>
      <sphereGeometry args={[0.22, 24, 24]} />
      <meshStandardMaterial color="#f7f8ed" roughness={0.68} />
    </mesh>
  );
}

function World(props: Scene3DProps) {
  const hideActors = props.phase === 'memory';
  return (
    <>
      <color attach="background" args={['#07100d']} />
      <fog attach="fog" args={['#07100d', 24, 58]} />
      <ambientLight intensity={0.72} />
      <directionalLight position={[9, 18, 7]} intensity={2.2} color="#f4ffe4" castShadow />
      <Sky distance={450000} sunPosition={[0, -1, 0]} turbidity={8} rayleigh={0.7} mieCoefficient={0.02} mieDirectionalG={0.9} />
      <Pitch />
      <CameraRig yaw={props.yaw} reducedMotion={props.reducedMotion} />
      {!hideActors && props.scenario.actors.map((actor) => (
        <Footballer key={actor.id} actor={actor} phase={props.phase} reducedMotion={props.reducedMotion} />
      ))}
      <Ball phase={props.phase} progress={props.progress} action={props.action} />
    </>
  );
}

export function Scene3D(props: Scene3DProps) {
  const fallback = <Tactical2DFallback {...props} />;
  return (
    <SceneErrorBoundary fallback={fallback}>
      <Canvas
        className="training-canvas"
        dpr={[1, 1.75]}
        shadows="basic"
        camera={{ position: [0, 1.72, 6.2], fov: 74, near: 0.05, far: 100 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        fallback={fallback}
      >
        <Suspense fallback={null}>
          <World {...props} />
        </Suspense>
      </Canvas>
    </SceneErrorBoundary>
  );
}
