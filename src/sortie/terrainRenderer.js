import {FRONT_RELIEF,FRONT_SPAN} from './frontMap.js';
import { groundFragment, groundVertex, skyFragment, skyVertex } from './terrainShader.js';
import { ALPINE_RELIEF, SIZE, TILE, terrainTexture } from './world.js';

function compile(gl,type,source) {
  const shader=gl.createShader(type);
  gl.shaderSource(shader,source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader,gl.COMPILE_STATUS)) return shader;
  const message=gl.getShaderInfoLog(shader);
  gl.deleteShader(shader);
  throw new Error(message);
}

function makeProgram(gl,vertex,fragment) {
  const program=gl.createProgram();
  let vs,fs;
  try {
    vs=compile(gl,gl.VERTEX_SHADER,vertex);
    fs=compile(gl,gl.FRAGMENT_SHADER,fragment);
    gl.attachShader(program,vs);
    gl.attachShader(program,fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    const uniforms=Object.fromEntries(['eye','forward','right','up','span','time','map','frontLine','mapSpan','highRelief']
      .map(name=>[name,gl.getUniformLocation(program,name)]));
    return { program, uniforms };
  } catch (err) {
    gl.deleteProgram(program);
    throw err;
  } finally {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
  }
}

function groundGrid() {
  const half=88, side=half*2+1;
  // A recenter moves the boundary only. Every overlapping triangle retains
  // the same world vertices and diagonal, including on the distant skyline.
  const offsets=Array.from({length:side},(_,i)=>(i-half)*48);
  const vertices=new Float32Array(side*side*2);
  const indices=new Uint16Array((side-1)**2*6);
  let j=0, k=0;
  for (const z of offsets) for (const x of offsets) {
    vertices[j++]=x; vertices[j++]=z;
  }
  for (let z=0; z<side-1; z++) for (let x=0; x<side-1; x++) {
    const a=z*side+x;
    indices.set([a,a+1,a+side,a+1,a+side+1,a+side],k);
    k+=6;
  }
  return { vertices,indices };
}

export class TerrainRenderer {
  constructor(gl) {
    this.gl=gl;
    this.sky=makeProgram(gl,skyVertex,skyFragment);
    try {
      this.ground=makeProgram(gl,groundVertex,groundFragment);
      const {vertices,indices}=groundGrid();
      this.count=indices.length;
      this.vao=gl.createVertexArray();
      gl.bindVertexArray(this.vao);
      this.vertices=gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,this.vertices);
      gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
      this.indices=gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,this.indices);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      this.texture=gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D,this.texture);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,SIZE,SIZE,0,gl.RGBA,gl.UNSIGNED_BYTE,terrainTexture());
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    } catch (err) {
      this.destroy();
      throw err;
    }
  }

  setMap(data) {
    const gl=this.gl;
    gl.bindTexture(gl.TEXTURE_2D,this.texture);
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,SIZE,SIZE,gl.RGBA,gl.UNSIGNED_BYTE,data);
  }

  use(pass,view,time) {
    const gl=this.gl,u=pass.uniforms;
    gl.useProgram(pass.program);
    gl.uniform3fv(u.eye,view.eye);
    gl.uniform3fv(u.forward,view.forward);
    gl.uniform3fv(u.right,view.right);
    gl.uniform3fv(u.up,view.up);
    gl.uniform2f(u.span,view.fov*view.width/view.height,view.fov);
    gl.uniform1f(u.time,time);
    gl.uniform1f(u.frontLine,view.frontLine??0);
    gl.uniform1f(u.mapSpan,view.frontTextureActive?FRONT_SPAN:TILE);
    gl.uniform1f(u.highRelief,view.frontTextureActive?FRONT_RELIEF:ALPINE_RELIEF);
    gl.uniform1i(u.map,0);
  }

  draw(view,time) {
    const gl=this.gl;
    gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,this.texture);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    this.use(this.sky,view,time);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.enable(gl.DEPTH_TEST);
    this.use(this.ground,view,time);
    gl.bindVertexArray(this.vao);
    gl.drawElements(gl.TRIANGLES,this.count,gl.UNSIGNED_SHORT,0);
    gl.bindVertexArray(null);
  }

  destroy() {
    const gl=this.gl;
    gl.deleteProgram(this.sky.program);
    if (this.ground) gl.deleteProgram(this.ground.program);
    if (this.texture) gl.deleteTexture(this.texture);
    if (this.vertices) gl.deleteBuffer(this.vertices);
    if (this.indices) gl.deleteBuffer(this.indices);
    if (this.vao) gl.deleteVertexArray(this.vao);
  }
}
