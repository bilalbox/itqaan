# /// script
# dependencies=["onnxruntime","kaldi-native-fbank","numpy"]
# ///
import subprocess,glob,os,numpy as np,onnxruntime as ort,kaldi_native_fbank as knf,sys
from concurrent.futures import ProcessPoolExecutor
S=None
def feats(x):
    o=knf.FbankOptions(); o.frame_opts.dither=0; o.frame_opts.snip_edges=False; o.frame_opts.samp_freq=16000; o.mel_opts.num_bins=80; o.mel_opts.high_freq=-400
    f=knf.OnlineFbank(o); f.accept_waveform(16000,x.tolist()); f.input_finished(); return np.stack([f.get_frame(i) for i in range(f.num_frames_ready)]).astype(np.float32)
def load(p,af=None):
    c=['ffmpeg','-v','error','-i',p]+(['-af',af] if af else [])+['-ac','1','-ar','16000','-f','f32le','-']
    return np.frombuffer(subprocess.run(c,capture_output=True).stdout,np.float32)
def sess():
    global S
    if S is None:
        o=ort.SessionOptions(); o.intra_op_num_threads=1; S=ort.InferenceSession('m/model.int8.onnx',o)
    return S
def logp(x):
    f=feats(x)[None]; return sess().run(None,{'x':f,'x_lens':np.array([f.shape[1]],np.int64)})[0][0]
def one(a):
    p,tag,af=a; out=f'lp{tag}/'+os.path.basename(p)[:-4]+'.npy'
    if not os.path.exists(out): np.save(out,logp(load(p,af)).astype(np.float32))
if __name__=='__main__':
    # second condition: roughly a phone held in a room: narrow band, echo, pink noise bed about 15 dB down, low-bitrate feel
    jobs=[(p,'',None) for p in glob.glob('aud/*.mp3')]+[(p,'_ph','highpass=f=200,lowpass=f=3800,aecho=0.8:0.6:35|70:0.35|0.2') for p in glob.glob('aud/*.mp3')]
    os.makedirs('lp',exist_ok=True); os.makedirs('lp_ph',exist_ok=True)
    with ProcessPoolExecutor(12) as x: list(x.map(one,jobs,chunksize=4))
    print(len(glob.glob('lp/*')),len(glob.glob('lp_ph/*')))
