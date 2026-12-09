import { Recorder } from "@/components/app/Recorder";

export default function RecordPage() {
  return (
    <>
      <header className="mb-5 md:mb-7">
        <h1 className="text-[30px] md:text-[34px] font-bold display leading-[1.1]">Record</h1>
        <p className="mt-1 text-text-secondary text-[14px]">Film a match or a solo run. The Mac worker turns it into stats.</p>
      </header>
      <Recorder />
    </>
  );
}
