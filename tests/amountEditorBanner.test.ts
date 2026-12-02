import { describe, it } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import ReactDOMServer from "react-dom/server";
import { AmountEditorBanner } from "../src/components/moodbite/AmountEditorBanner";

describe("AmountEditorBanner Component", () => {
  it("renders when isOpen is true and includes proper mobile attributes", () => {
    let saved = "";
    let closed = false;

    const element = React.createElement(AmountEditorBanner, {
      isOpen: true,
      itemName: "Heavy Cream",
      initialAmount: "200ml",
      onSave: (amt) => {
        saved = amt;
      },
      onClose: () => {
        closed = true;
      },
    });

    const html = ReactDOMServer.renderToStaticMarkup(element);

    assert.ok(html.includes("Heavy Cream"), "Should display item name");
    assert.ok(
      html.includes('enterKeyHint="done"'),
      "Should specify enterKeyHint='done' for mobile keyboards",
    );
    assert.ok(html.includes("Quick:"), "Should display quick presets label");
    assert.ok(html.includes("200g"), "Should include 200g preset");
    assert.ok(html.includes("1 can"), "Should include 1 can preset");
    assert.ok(html.includes("Clear"), "Should include Clear button when initialAmount exists");
  });

  it("returns null when isOpen is false", () => {
    const element = React.createElement(AmountEditorBanner, {
      isOpen: false,
      itemName: "Heavy Cream",
      onSave: () => {},
      onClose: () => {},
    });

    const html = ReactDOMServer.renderToStaticMarkup(element);
    assert.equal(html, "", "Should render nothing when closed");
  });
});
