"""BASSEQ (116): the legacy alias of EQ-7 in Bass mode, through the real registry and its
block entry (tests/new_effects_host.c). Host evidence only; the DSP cost in load_budget.h is an estimate until
the ARM emulator and the pedal measure it."""
import ctypes as ct,json,math,unittest
from new_effect_probe import ROOT
from new_effect_probe import FS,Probe,rms,sine,tone
B50,B100,B200,B400,B800,B1K6,B3K2,LEVEL=range(8)
CENTRES=[50.,100.,200.,400.,800.,1600.,3200.]
def noise(n,a=.3,seed=1):
    out=[];s=seed
    for _ in range(n):s=(s*1103515245+12345)&0x7fffffff;out.append(a*(s/0x3fffffff-1.))
    return out
class BassEqTests(Probe,unittest.TestCase):
    TYPE=116;NAME='basseq'
    SETS=[{},{B50:15.,B100:-15.,B200:6.,B400:-6.,B800:12.,B1K6:-12.,B3K2:15.,LEVEL:-15.},{B50:-15.,B800:-15.,LEVEL:15.}]
    def db(self,f,params,a=.1):
        n=FS*2 if f<200 else FS//2
        y=self.render(sine(f,n,a),params)[n//2:]
        return 20*math.log10(tone(y,f)/a)
    def test_registry(self):
        self.assertEqual(self.c.lib_name(self.TYPE),b'BASSEQ')
        catalog=json.loads((ROOT/'web/effects-48k.json').read_text())
        effect=catalog['effects'][str(self.TYPE)]
        self.assertEqual(effect['alias'],119)
        self.assertEqual([p['name'] for p in effect['params']], ['50','100','200','400','800','1.6K','3.2K','LEVEL'])
        self.assertNotIn(self.TYPE,catalog['picker'][effect['category']])
        self.assertEqual(self.c.lib_parameter_count(self.TYPE),8)
        self.c.lib_bound.restype=ct.c_float
        for p in range(8):self.assertEqual([self.c.lib_bound(self.TYPE,p,i) for i in range(3)],[-15.,15.,0.],p)
    def test_block_equals_sample(self):
        for params in self.SETS:self.check_parity(params)
    def test_flat_is_transparent(self):
        for f in (41.2,100.,1000.,6000.):self.assertAlmostEqual(self.db(f,{}),0.,delta=.01,msg=f)
    def test_each_band_gives_its_setting_at_its_centre(self):
        """Each bell gives its specified gain at its centre; the other bands at 0 dB are transparent."""
        for band,f in enumerate(CENTRES):
            for g in (15.,-15.,6.):
                self.assertAlmostEqual(self.db(f,{band:g}),g,delta=.3,msg=(band,f,g))
    def test_bands_stay_in_their_place(self):
        """Boosts taper away from their centres, including bands spaced one octave apart."""
        self.assertAlmostEqual(self.db(800.,{B50:15.}),0.,delta=.3)
        self.assertLess(self.db(400.,{B3K2:15.}),1.2)
        self.assertLess(self.db(800.,{B400:12.}),5.)
        self.assertGreater(self.db(800.,{B400:12.}),.5)
    def test_level(self):
        self.assertAlmostEqual(self.db(1000.,{LEVEL:-6.}),-6.,delta=.05)
        self.assertAlmostEqual(self.db(1000.,{LEVEL:15.}),15.,delta=.05)
    def test_silence_stays_silence(self):
        self.assertEqual(self.render([0.]*FS,{B50:15.,B3K2:15.}),[0.]*FS)
    def test_hot_input_stays_bounded(self):
        y=self.render(noise(FS,a=4.),{B50:15.,B100:15.,LEVEL:15.})
        self.assertTrue(all(math.isfinite(v) and abs(v)<=12. for v in y))
if __name__=='__main__':unittest.main()
