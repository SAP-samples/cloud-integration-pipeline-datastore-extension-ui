sap.ui.define(
    ["sap/fe/core/AppComponent", "sap/ui/model/json/JSONModel"],
    function (Component, JSONModel) {
        "use strict";

        return Component.extend("datastoresui.Component", {
            metadata: {
                manifest: "json"
            },

            init: function () {
                var sTenantId = sessionStorage.getItem("datastores_tenantId") || "";

                Component.prototype.init.apply(this, arguments);

                var that = this;

                // Fiori elements re-renders the ListReport custom-action button (resetting it to its
                // manifest text "Select Tenant") when returning from the object page, so updating it
                // once at startup isn't enough. Re-apply the tenant label on every navigation.
                var oRouter = this.getRouter && this.getRouter();
                if (oRouter && typeof oRouter.attachRouteMatched === "function") {
                    oRouter.attachRouteMatched(function () {
                        if (that._sTenantLabel) { that._updateTenantButtonText(that._sTenantLabel); }
                    });
                }

                // Set X-Tenant-Id on the OData V4 model so all data requests use the selected tenant.
                // window.fetch interception does NOT work for OData V4 model requests (they use XHR).
                if (sTenantId) {
                    var oModel = this.getModel();
                    if (oModel && typeof oModel.changeHttpHeaders === "function") {
                        oModel.changeHttpHeaders({ "X-Tenant-Id": sTenantId });
                    }
                }

                // Load tenants for the "Select Tenant" dialog dropdown
                // Use OData model binding instead of fetch() so routing works in deployed version too
                var oModel = this.getModel();
                if (oModel) {
                    oModel.bindList("/Tenants").requestContexts(0, 100)
                        .then(function (aContexts) {
                            var aTenants = aContexts.map(function (c) { return c.getObject(); });

                            // Pick the active tenant. Fall back to the default (first) tenant when
                            // sessionStorage is empty OR holds an id that's no longer in the config
                            // (e.g. a tenant was removed). Persisting it keeps sessionStorage, the model
                            // header, the button and the custom-action fetches all in agreement — otherwise
                            // reads would silently use the default while actions sent the unknown id and 400'd.
                            var sActiveId = sTenantId;
                            var bKnown = aTenants.some(function (t) { return t.id === sActiveId; });
                            if (!bKnown && aTenants.length) {
                                sActiveId = aTenants[0].id;
                                try { sessionStorage.setItem("datastores_tenantId", sActiveId); } catch (e) { /* ignore */ }
                                try {
                                    if (oModel && typeof oModel.changeHttpHeaders === "function") {
                                        oModel.changeHttpHeaders({ "X-Tenant-Id": sActiveId });
                                    }
                                } catch (e) { /* model busy; sessionStorage is set so actions/next cycle use it */ }
                            }

                            that.setModel(new JSONModel({
                                tenants: aTenants,
                                selectedTenantId: sActiveId || ""
                            }), "tenantModel");

                            var oActive = aTenants.find(function (t) { return t.id === sActiveId; }) || aTenants[0];
                            if (oActive) {
                                that._sTenantLabel = oActive.label;
                                that._updateTenantButtonText(oActive.label);
                                that._updateTenantHeaderColor(oActive.headerColor);
                            }
                        })
                        .catch(function (e) {
                            console.error("[Tenant] Failed to load tenants:", e);
                        });
                }

                // Load custom CSS (ensures it works in FLP/managed approuter)
                var sPath = sap.ui.require.toUrl("datastoresui/css/style.css");
                if (!document.querySelector("link[href*='css/style.css']")) {
                    var oLink = document.createElement("link");
                    oLink.rel = "stylesheet";
                    oLink.href = sPath;
                    document.head.appendChild(oLink);
                }
            },

            _updateTenantHeaderColor: function (sHexColor) {
                var bValidHexColor = /^#[0-9a-fA-F]{6}$/.test(String(sHexColor || ""));
                document.body.classList.toggle("datastoresTenantColored", bValidHexColor);
                if (bValidHexColor) {
                    document.body.style.setProperty("--datastores-tenant-header-color", sHexColor);
                } else {
                    document.body.style.removeProperty("--datastores-tenant-header-color");
                }
            },

            _updateTenantButtonText: function (sLabel) {
                sap.ui.require(["sap/ui/core/Element"], function (Element) {
                    var sText = sLabel + "  ▾";
                    function applyText() {
                        if (Element.registry && typeof Element.registry.filter === "function") {
                            Element.registry.filter(function (oEl) {
                                return oEl.isA && oEl.isA("sap.m.Button") &&
                                       typeof oEl.getId === "function" &&
                                       oEl.getId().indexOf("SwitchTenant") !== -1;
                            }).forEach(function (oBtn) { oBtn.setText(sText); });
                        }
                    }
                    applyText();
                    setTimeout(applyText, 500);
                });
            }
        });
    }
);
